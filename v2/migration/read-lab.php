<?php
// Run under PHP CLI inside the existing ciritas-v15 web container only.
// Send one in-memory frame to the migration process. Never log row contents.
declare(strict_types=1);
if (PHP_SAPI !== 'cli' || !getenv('LAB_ADMIN') || !getenv('LAB_DB')) exit(2);
ini_set('display_errors', '0');
function ensure(bool $ok): void {
    if (!$ok) throw new RuntimeException('Source contract mismatch');
}

try {
    require '/var/www/html/app/bootstrap.php';
    ensure(cfg('db.host') === 'db' && cfg('db.name') === 'ciritas_lab' && cfg('mail.enabled') === false);
    $db = db();
    ensure($db->query('SELECT DATABASE()')->fetchColumn() === 'ciritas_lab');
    $names = $db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    sort($names, SORT_STRING);
    ensure(count($names) === 21);
    foreach ($names as $name) ensure(preg_match('/^[a-zA-Z0-9_]+$/D', $name) === 1);
    $db->exec('SET SESSION lock_wait_timeout=5');
    $db->exec('SET SESSION information_schema_stats_expiry=0');
    // One shared lock across MyISAM and InnoDB. Release before any target writes.
    $db->exec('LOCK TABLES '.implode(',', array_map(fn($t)=>"`$t` READ", $names)));
    try {
        foreach (['csOrders', 'csOrdersV15'] as $table) {
            ensure((int)$db->query("SELECT COUNT(*) FROM `$table`
                WHERE COALESCE(Email,'') NOT LIKE '%@example.invalid'
                   OR COALESCE(Comments,'') NOT LIKE 'CIRITAS-LAB %'")->fetchColumn() === 0);
        }
        ensure($db->query('SELECT Name FROM csSoftProducts WHERE ID=1')->fetchColumn() === 'CIRITAS-LAB');
        foreach (['TRIGGERS'=>'TRIGGER_SCHEMA', 'ROUTINES'=>'ROUTINE_SCHEMA', 'EVENTS'=>'EVENT_SCHEMA',
                  'VIEWS'=>'TABLE_SCHEMA'] as $kind=>$field) {
            ensure((int)$db->query("SELECT COUNT(*) FROM information_schema.$kind WHERE $field=DATABASE()")->fetchColumn() === 0);
        }
        $meta = $db->query('SELECT TABLE_NAME,ENGINE,AUTO_INCREMENT FROM information_schema.TABLES
            WHERE TABLE_SCHEMA=DATABASE()')->fetchAll(PDO::FETCH_UNIQUE | PDO::FETCH_ASSOC);
        ensure(count($meta) === count($names));
        $tables = [];
        foreach ($names as $name) {
            $columns = $select = $keys = [];
            foreach ($db->query("SHOW FULL COLUMNS FROM `$name`") as $c) {
                $field = $c['Field'];
                ensure(preg_match('/^[a-zA-Z0-9_]+$/D', $field) === 1);
                $columns[$field] = [$c['Type'], $c['Collation'], $c['Null'], $c['Key'], $c['Extra']];
                if ($c['Key']==='PRI') $keys[]=$field;
                // HEX of the bytes avoids connection charset conversion, including for BLOBs.
                $select[] = "HEX(CAST(`$field` AS BINARY)) AS `$field`";
            }
            ensure(count($keys)===1);
            $indexes = [];
            foreach ($db->query("SHOW INDEX FROM `$name`") as $idx) {
                $indexes[$idx['Key_name']][(int)$idx['Seq_in_index']-1] = [$idx['Column_name'], (int)$idx['Non_unique']];
            }
            ksort($indexes);
            $ddl = $db->query("SHOW CREATE TABLE `$name`")->fetchColumn(1);
            $rows = $db->query('SELECT '.implode(',', $select)." FROM `$name` ORDER BY `{$keys[0]}`")->fetchAll(PDO::FETCH_ASSOC);
            ensure(count($rows) === (int)$db->query("SELECT COUNT(*) FROM `$name`")->fetchColumn());
            $tables[$name] = ['engine'=>$meta[$name]['ENGINE'], 'next'=>$meta[$name]['AUTO_INCREMENT'],
                'columns'=>$columns,'indexes'=>$indexes,'ddlHex'=>bin2hex($ddl),'rows'=>$rows];
        }
    } finally {
        $db->exec('UNLOCK TABLES');
    }
    echo json_encode(['timezone'=>date_default_timezone_get(), 'tables'=>$tables], JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    fwrite(STDERR, 'Lab snapshot rejected at step '.$error->getLine().PHP_EOL);
    exit(1);
}
