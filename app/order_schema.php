<?php
// CLI only, from the project root. No schema changes on web requests.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$action = $argv[1] ?? '';
if (!in_array($action, ['prepare','install','verify','freeze-empty'], true)) exit(2);

function schema_require(bool $ok, string $step): void {
    if (!$ok) throw new RuntimeException($step);
}

function schema_engine(PDO $pdo, string $table): ?string {
    $q = $pdo->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?');
    $q->execute([$table]);
    $engine = $q->fetchColumn();
    return $engine === false ? null : (string)$engine;
}

function schema_columns(PDO $pdo, string $table): array {
    return array_column($pdo->query("SHOW COLUMNS FROM $table")->fetchAll(), 'Type', 'Field');
}

function schema_unique(PDO $pdo, string $table, array $required): void {
    $keys = [];
    foreach ($pdo->query("SHOW INDEX FROM $table") as $index) {
        if (!$index['Non_unique']) $keys[$index['Key_name']][] = $index['Column_name'];
    }
    foreach ($required as $field) schema_require(in_array([$field], $keys, true), 'UNIQUE_'.$field);
}

try {
    require getcwd().'/app/bootstrap.php';
    $pdo = db();
    $lock = 'ciritas.schema.'.substr(hash('sha256', cfg('db.name')), 0, 40);
    $q = $pdo->prepare('SELECT GET_LOCK(?, 3)');
    $q->execute([$lock]);
    schema_require((int)$q->fetchColumn() === 1, 'LOCK');
    $old = schema_columns($pdo, 'csOrders');
    $fields = ['ID','OrderNumber','OrderDate','ProductID','PriceID','Amount','TotalSum',
        'Organization','LegalAddress','PostAddress','INN','KPP','OKPO','OKONH','BIK','Bank',
        'RAccount','KAccount','Fax','Phone','Email','LastName','FirstName','MiddleName','WhereFrom','Comments'];
    schema_require(!array_diff($fields, array_keys($old)) && $old['TotalSum'] === 'decimal(7,2)'
        && preg_match('/^int\b/i', $old['ID']) && preg_match('/^int\b/i', $old['OrderNumber'])
        && !array_intersect(['OrderSnapshot','CartID'], array_keys($old)), 'LEGACY_COLUMNS');
    $pdo->query('SELECT c.Code,c.IsOrdered,i.PriceID,i.ProductID,i.Amount
        FROM cart c JOIN cart_items i ON c.ID=i.CartID LIMIT 0');
    $install = in_array($action, ['prepare','install'], true);
    $pdo->query('SELECT MAX(ID), MAX(OrderNumber) FROM csOrders');
    foreach ($pdo->query("SELECT Value FROM csSettings WHERE Name='LastOrderNumber'") as $item) {
        $value = trim((string)$item['Value']);
        schema_require(preg_match('/^[0-9]+$/D', $value) && (int)$value < 2147483647, 'COUNTER');
    }
    if ($install && schema_engine($pdo, 'csOrdersV15') === null) {
        // LIKE copies the column definitions, never the orders. ALTER only the new empty table.
        $pdo->exec('CREATE TABLE csOrdersV15 LIKE csOrders');
        $pdo->exec('ALTER TABLE csOrdersV15 ENGINE=InnoDB,
            ADD COLUMN CartID INT NOT NULL, ADD COLUMN OrderSnapshot MEDIUMBLOB NOT NULL,
            ADD UNIQUE KEY v15_cart (CartID), ADD UNIQUE KEY v15_number (OrderNumber),
            ADD KEY v15_history (OrderDate, ID)');
    }
    schema_require(schema_engine($pdo, 'csOrdersV15') === 'InnoDB', 'ORDER_ENGINE');
    $columns = schema_columns($pdo, 'csOrdersV15');
    schema_require(!array_diff_assoc($old, $columns) && count($columns) === count($old)+2
        && preg_match('/^int\b/i', $columns['CartID'] ?? '')
        && ($columns['OrderSnapshot'] ?? '') === 'mediumblob', 'ORDER_COLUMNS');
    schema_unique($pdo, 'csOrdersV15', ['ID','CartID','OrderNumber']);
    if ($install && schema_engine($pdo, 'csOrderSequenceV15') === null) {
        $pdo->exec('CREATE TABLE csOrderSequenceV15 (
            ID TINYINT NOT NULL PRIMARY KEY, LastID INT NOT NULL, LastNumber INT NOT NULL,
            Enabled TINYINT NOT NULL
        ) ENGINE=InnoDB');
        schema_require(schema_engine($pdo, 'csOrderSequenceV15') === 'InnoDB', 'SEQUENCE_ENGINE');
        $pdo->exec('INSERT INTO csOrderSequenceV15 (ID,LastID,LastNumber,Enabled) VALUES (1,0,0,0)');
    }
    schema_require(schema_engine($pdo, 'csOrderSequenceV15') === 'InnoDB', 'SEQUENCE_ENGINE');
    schema_unique($pdo, 'csOrderSequenceV15', ['ID']);
    $seq = schema_columns($pdo, 'csOrderSequenceV15');
    foreach (['ID'=>'tinyint','LastID'=>'int','LastNumber'=>'int','Enabled'=>'tinyint'] as $field=>$type) {
        schema_require((bool)preg_match('/^'.$type.'\b/i', $seq[$field] ?? ''), 'SEQUENCE_COLUMNS');
    }
    $pdo->beginTransaction();
    $state = $pdo->query('SELECT LastID,LastNumber,Enabled FROM csOrderSequenceV15 WHERE ID=1 FOR UPDATE')->fetch();
    schema_require((bool)$state, 'SEQUENCE_ROW');
    if ($action === 'prepare') {
        // A fresh installation stays closed until the new checkout code is in place.
        if (!$pdo->query('SELECT 1 FROM csOrdersV15 LIMIT 1')->fetchColumn()) {
            $pdo->exec('UPDATE csOrderSequenceV15 SET Enabled=0 WHERE ID=1');
        }
    } elseif ($action === 'freeze-empty') {
        schema_require(!$pdo->query('SELECT 1 FROM csOrdersV15 LIMIT 1')->fetchColumn(), 'NEW_ORDERS_EXIST');
        $pdo->exec('UPDATE csOrderSequenceV15 SET Enabled=0 WHERE ID=1');
    } elseif ($install && (int)$state['Enabled'] === 0) {
        $pdo->exec('UPDATE csOrderSequenceV15 SET Enabled=1 WHERE ID=1');
    } else {
        schema_require((int)$state['Enabled'] === 1, 'SEQUENCE_DISABLED');
    }
    $pdo->commit();
    echo "CIRITAS SCHEMA OK $action\n";
} catch (Throwable $e) {
    $step = $e instanceof PDOException ? 'SQL_'.(int)($e->errorInfo[1] ?? 0) : $e->getMessage();
    echo 'STOP '.(preg_match('/^[A-Z_0-9]+$/D', $step) ? $step : 'SCHEMA')."\n";
    exit(1);
}
