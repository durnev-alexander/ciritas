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

function order_next_number(): int {
    try {
        $pdo = db();
        $st = $pdo->prepare("UPDATE csSettings SET Value=LAST_INSERT_ID(CAST(Value AS UNSIGNED)+1) WHERE Name='LastOrderNumber'");
        $st->execute();
        if ($st->rowCount() > 0) {
            $number = (int)$pdo->query('SELECT LAST_INSERT_ID()')->fetchColumn();
            if ($number > 0) return $number;
        }
    } catch (Throwable) {
        // Fall back to an order ID-based value when the legacy setting is unavailable.
    }
    return 0;
}

function order_insert(array $values): int {
    $columns = order_columns();
    $data = [];
    foreach ($values as $column => $value) {
        if (isset($columns[$column])) $data[$column] = $value;
    }
    if (!$data) throw new RuntimeException('Не удалось сопоставить поля заказа со схемой csOrders.');

    $names = array_keys($data);
    $quoted = array_map(static fn(string $name): string => '`'.$name.'`', $names);
    $sql = 'INSERT INTO csOrders ('.implode(',', $quoted).') VALUES ('.implode(',', array_fill(0, count($names), '?')).')';
    db()->prepare($sql)->execute(array_values($data));
    return (int)db()->lastInsertId();
}

final class OrderNeedsReview extends RuntimeException {}
final class OrderAmountTooLarge extends RuntimeException {}

// Check both legacy amounts before either non-transactional write.
function order_check_total(PDO $pdo, float $total): void {
    $orderType = order_columns()['TotalSum']['Type'] ?? null;
    $cartType = $pdo->query("SHOW COLUMNS FROM cart LIKE 'TotalSum'")->fetchColumn(1);
    if (!$orderType || !$cartType) throw new RuntimeException('Нет поля суммы заказа.');
    foreach ([$orderType, $cartType] as $type) {
        if (preg_match('/^decimal\((\d+),(\d+)\)/i', $type, $digits)
            && abs($total) >= 10 ** ((int)$digits[1] - (int)$digits[2])) {
            throw new OrderAmountTooLarge();
        }
    }
}

// Called under the same cart lock as shop edits. Never retry an INSERT on failure.
function order_save(array $cart, array $values, int $type, int $delivery, int $extraId): array {
    $pdo = db();
    $cartId = (int)$cart['ID'];
    $items = cart_items($cartId);
    if (!$items) throw new RuntimeException('Корзина пуста.');
    $extra = cart_extra_product($extraId);
    $delivery = $delivery === 1 ? 1 : 0;
    $total = cart_total_with_options($items, $delivery, $extra);
    order_check_total($pdo, $total);
    $id = null;
    $number = 0;
    $pdo->beginTransaction();
    try {
        $number = order_next_number();
        $id = order_insert(['OrderNumber'=>$number, 'TotalSum'=>$total] + $values);
        if ($id < 1) throw new RuntimeException('Нет идентификатора заказа.');
        $link = $pdo->prepare('UPDATE cart SET IsOrdered=?, TotalSum=?, zType=?, Delivery=?, ExtraProduct=?
            WHERE ID=? AND Code=? AND (IsOrdered IS NULL OR IsOrdered=0)');
        $link->execute([$id, $total, $type === 1 ? 1 : 0, $delivery, (int)($extra['ID'] ?? 0), $cartId, $cart['Code']]);
        if ($link->rowCount() !== 1) throw new RuntimeException('Не удалось связать заказ с корзиной.');

        // A non-strict server can silently clip a legacy DECIMAL amount.
        $check = $pdo->prepare('SELECT c.TotalSum AS CartTotal, o.TotalSum AS OrderTotal
            FROM cart c JOIN csOrders o ON o.ID=c.IsOrdered WHERE c.ID=? AND o.ID=?');
        $check->execute([$cartId, $id]);
        $row = $check->fetch();
        if (!$row || (float)$row['CartTotal'] !== $total || (float)$row['OrderTotal'] !== $total) {
            throw new RuntimeException('Не удалось подтвердить сумму заказа.');
        }
        if (!$pdo->commit()) throw new RuntimeException('Не удалось подтвердить запись заказа.');
        return [$id, $number ?: $id, $total];
    } catch (Throwable $error) {
        // MyISAM can retain either write after rollback. Keep evidence for reconciliation.
        try {
            if ($pdo->inTransaction() && !$pdo->rollBack()) throw new RuntimeException();
            $check = $pdo->prepare('SELECT IsOrdered, EXISTS(SELECT 1 FROM csOrders WHERE ID=?) AS HasOrder
                FROM cart WHERE ID=? AND Code=?');
            $check->execute([$id, $cartId, $cart['Code']]);
            $row = $check->fetch();
            $review = !$row || $id === 0 || $row['HasOrder'] || (int)$row['IsOrdered'] !== 0;
        } catch (Throwable) {
            $review = true;
        }
        if ($review) {
            error_log(sprintf('CIRITAS order review cart=%d order=%d number=%d', $cartId, $id, $number));
            throw new OrderNeedsReview();
        }
        throw $error;
    }
}
