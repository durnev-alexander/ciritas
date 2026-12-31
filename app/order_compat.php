<?php

function order_columns(): array {
    static $columns;
    if (is_array($columns)) return $columns;
    $columns = [];
    try {
        foreach (db()->query('SHOW COLUMNS FROM csOrders')->fetchAll() as $row) {
            $columns[(string)$row['Field']] = $row;
        }
    } catch (Throwable) {
        // Keep an empty set; callers can show a configuration error safely.
    }
    return $columns;
}

function order_has_column(string $name): bool {
    return isset(order_columns()[$name]);
}

function order_first_column(array $candidates): ?string {
    foreach ($candidates as $name) {
        if (order_has_column($name)) return $name;
    }
    return null;
}

function order_db_text(string $value): string {
    $charset = strtolower((string)cfg('db.charset', 'latin1'));
    if ($value === '' || str_contains($charset, 'utf8')) return $value;
    return mb_convert_encoding($value, 'Windows-1251', 'UTF-8');
}

final class OrderNeedsReview extends RuntimeException {}
final class OrderAmountTooLarge extends RuntimeException {}
final class OrderQuoteChanged extends RuntimeException {}

// Bind the form to the server's actual offer, including the selectable options.
function order_quote(array $items, array $extras): string {
    return hash('sha256', serialize([$items, $extras, CART_COURIER_FEE]));
}

function order_cents(string $price): int {
    if (!preg_match('/^([0-9]{1,9})(?:\.(\d{1,2}))?$/D', $price, $m)) {
        throw new RuntimeException('Неверная цена.');
    }
    return (int)$m[1] * 100 + (int)str_pad($m[2] ?? '', 2, '0');
}

function order_decimal(int $cents): string {
    return sprintf('%d.%02d', intdiv($cents, 100), $cents % 100);
}

// Save only the selected options. Catalogue strings are converted once, before JSON encoding.
function order_snapshot(int $cartId, int $type, int $delivery, int $extraId, string $quote): array {
    $items = cart_items($cartId);
    $extras = cart_extra_products();
    if (!$items || cart_unavailable_ids($cartId, $items)
        || !hash_equals(order_quote($items, $extras), $quote)
        || !in_array($delivery, [0, 1], true) || !in_array($type, [0, 1], true)) {
        throw new OrderQuoteChanged();
    }
    $shipping = $delivery * CART_COURIER_FEE * 100;
    $total = $shipping;
    $extra = null;
    foreach ($extras as $option) {
        if ((int)$option['ID'] !== $extraId) continue;
        $price = order_cents($option['Price']);
        $total += $price;
        $extra = ['ID'=>$extraId, 'Name'=>legacy($option['Name']), 'Price'=>order_decimal($price)];
        break;
    }
    if ($extraId !== 0 && !$extra) throw new OrderQuoteChanged();
    $lines = [];
    foreach ($items as $item) {
        $qty = (int)$item['Amount'];
        if ($qty < 1 || $qty > 999) throw new OrderQuoteChanged();
        $price = order_cents($item['Price']);
        $sum = $price * $qty;
        $total += $sum;
        $lines[] = [
            'ID'=>(int)$item['ID'], 'ProductID'=>(int)$item['ProductID'], 'PriceID'=>(int)$item['PriceID'],
            'ProductName'=>legacy($item['ProductName']), 'Title'=>legacy($item['Title']),
            'Amount'=>$qty, 'Price'=>order_decimal($price), 'LineTotal'=>order_decimal($sum),
        ];
    }
    if ($total > 9999999) throw new OrderAmountTooLarge(); // DECIMAL(7,2)
    return [
        'version'=>1, 'zType'=>$type, 'Delivery'=>$delivery, 'DeliveryPrice'=>order_decimal($shipping),
        'items'=>$lines, 'extra'=>$extra, 'TotalSum'=>order_decimal($total),
    ];
}

// This singleton row also lets the deployment tool stop new writes before a rollback.
function order_allocate(PDO $pdo): array {
    $seq = $pdo->query('SELECT LastID, LastNumber, Enabled FROM csOrderSequenceV15 WHERE ID=1 FOR UPDATE')->fetch();
    if (!$seq || (int)$seq['Enabled'] !== 1) throw new RuntimeException('Оформление недоступно.');
    $id = (int)$seq['LastID'];
    $number = (int)$seq['LastNumber'];
    foreach (['csOrders', 'csOrdersV15'] as $table) {
        $max = $pdo->query("SELECT MAX(ID), MAX(OrderNumber) FROM $table")->fetch(PDO::FETCH_NUM);
        $id = max($id, (int)$max[0]);
        $number = max($number, (int)$max[1]);
    }
    $settings = $pdo->query("SELECT Value FROM csSettings WHERE Name='LastOrderNumber'");
    foreach ($settings as $setting) {
        $value = trim((string)$setting['Value']);
        if (!preg_match('/^[0-9]+$/D', $value)) throw new RuntimeException('Некорректный счётчик.');
        $number = max($number, (int)$value);
    }
    if ($id >= 2147483647 || $number >= 2147483647) throw new RuntimeException('Нет свободного номера.');
    $update = $pdo->prepare('UPDATE csOrderSequenceV15 SET LastID=?, LastNumber=? WHERE ID=1 AND Enabled=1');
    $update->execute([++$id, ++$number]);
    if ($update->rowCount() !== 1) throw new RuntimeException('Не удалось выделить номер.');
    return [$id, $number];
}

function order_write(PDO $pdo, array $data): void {
    $columns = array_keys($data);
    foreach ($columns as $key) {
        if (!preg_match('/^[A-Za-z][A-Za-z0-9_]*$/D', $key)) throw new LogicException('Недопустимое поле.');
    }
    $names = implode(',', array_map(static fn($key) => '`'.$key.'`', $columns));
    $marks = implode(',', array_fill(0, count($columns), '?'));
    $pdo->prepare("INSERT INTO csOrdersV15 ($names) VALUES ($marks)")->execute(array_values($data));
    // Some hosts truncate overflowing fields instead of rejecting the insert.
    $check = $pdo->prepare("SELECT $names FROM csOrdersV15 WHERE ID=?");
    $check->execute([$data['ID']]);
    $saved = $check->fetch();
    foreach ($data as $key => $value) {
        if (!isset($saved[$key]) || (string)$saved[$key] !== (string)$value) {
            throw new RuntimeException('Не удалось проверить сохранённый заказ.');
        }
    }
}

// The caller holds the cart lock. Only InnoDB participates in writes.
// The unique CartID is the closure record, including after a lost COMMIT response.
function order_save(array $cart, array $values, int $type, int $delivery, int $extraId, string $quote): array {
    $pdo = db();
    $cartId = (int)$cart['ID'];
    $snapshot = order_snapshot($cartId, $type, $delivery, $extraId, $quote);
    $payload = json_encode($snapshot, JSON_THROW_ON_ERROR);
    $total = $snapshot['TotalSum'];
    $committing = false;
    // Refuse checkout after an incomplete restore or an engine change.
    $engines = $pdo->query("SELECT COUNT(*) FROM information_schema.TABLES
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('csOrdersV15','csOrderSequenceV15')
        AND ENGINE='InnoDB'")->fetchColumn();
    if ((int)$engines !== 2) throw new RuntimeException('Оформление недоступно.');
    $pdo->beginTransaction();
    try {
        [$id, $number] = order_allocate($pdo);
        order_write($pdo, [
            'ID'=>$id, 'OrderNumber'=>$number, 'CartID'=>$cartId,
            'TotalSum'=>$total, 'OrderSnapshot'=>$payload,
        ] + $values);
        $committing = true;
        if (!$pdo->commit()) throw new RuntimeException('Не удалось подтвердить запись заказа.');
        return [$id, $number, (float)$total];
    } catch (Throwable $error) {
        try {
            if ($pdo->inTransaction()) $pdo->rollBack();
        } catch (Throwable) {
            // A broken connection cannot commit an unfinished transaction.
        }
        if ($committing) {
            error_log(sprintf('CIRITAS order review cart=%d order=%d number=%d', $cartId, $id, $number));
            throw new OrderNeedsReview();
        }
        throw $error;
    }
}
