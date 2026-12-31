<?php

const CART_COURIER_FEE = 1000;

function cart_cookie_options(): array {
    return [
        'expires' => time() + 60 * 60 * 24 * 5,
        'path' => '/',
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'Lax',
    ];
}

function cart_current(): ?array {
    $id = (int)($_COOKIE['cartID'] ?? 0);
    $code = (string)($_COOKIE['cartCode'] ?? '');
    if ($id < 1 || $code === '') return null;
    $q = db()->prepare('SELECT * FROM cart WHERE ID=? AND Code=? AND (IsOrdered IS NULL OR IsOrdered=0)
        AND NOT EXISTS (SELECT 1 FROM csOrdersV15 o WHERE o.CartID=cart.ID) LIMIT 1');
    $q->execute([$id, $code]);
    return $q->fetch() ?: null;
}

function cart_create(): array {
    $code = bin2hex(random_bytes(8));
    // In strict mode the legacy NOT NULL text column needs an explicit value.
    try {
        $insert = db()->prepare("INSERT INTO cart (zDate, Code, Comments) VALUES (?, ?, '')");
    } catch (PDOException $e) {
        // Older schemas may omit Comments. Only retry preparation, never a write.
        if (($e->errorInfo[1] ?? null) !== 1054) throw $e;
        $insert = db()->prepare('INSERT INTO cart (zDate, Code) VALUES (?, ?)');
    }
    $insert->execute([time(), $code]);
    $id = (int)db()->lastInsertId();
    setcookie('cartID', (string)$id, cart_cookie_options());
    setcookie('cartCode', $code, cart_cookie_options());
    $_COOKIE['cartID'] = (string)$id;
    $_COOKIE['cartCode'] = $code;
    return ['ID' => $id, 'Code' => $code];
}

function cart_get_or_create(): array {
    return cart_current() ?: cart_create();
}

// Coordinate the shop's writers even when the legacy cart tables use MyISAM.
function cart_with_write_lock(int $cartId, callable $write): mixed {
    if ($cartId < 1) return $write(); // A new cart has no shared ID yet.
    if (($_SESSION['_order_review'] ?? null) === $cartId) {
        throw new RuntimeException('Заказ требует сверки.');
    }
    $pdo = db();
    $name = 'ciritas.cart.'.substr(hash('sha256', cfg('db.name').'/'.$cartId), 0, 40);
    $lock = $pdo->prepare('SELECT GET_LOCK(?, 3)');
    $lock->execute([$name]);
    if ((int)$lock->fetchColumn() !== 1) throw new RuntimeException('Корзина занята.');
    try {
        $current = cart_current();
        if (!$current || (int)$current['ID'] !== $cartId) throw new RuntimeException('Корзина уже закрыта.');
        return $write($current);
    } finally {
        try {
            $pdo->prepare('SELECT RELEASE_LOCK(?)')->execute([$name]);
        } catch (Throwable) {
            // Closing the non-persistent connection also releases the lock.
            error_log('CIRITAS cart unlock failed cart='.$cartId);
        }
    }
}

/**
 * Current license visibility. Supports legacy schemas before the admin migration.
 */
function price_active_condition(string $alias = ''): string {
    static $column = false;
    if ($column === false) {
        $column = '';
        try {
            $columns = db()->query('SHOW COLUMNS FROM csSoftPrices')->fetchAll(PDO::FETCH_COLUMN);
            foreach (['IsActive', 'Active', 'IsEnabled', 'Enabled'] as $candidate) {
                foreach ($columns as $name) {
                    if (strcasecmp((string)$name, $candidate) === 0) {
                        $column = (string)$name;
                        break 2;
                    }
                }
            }
        } catch (Throwable) {}
    }
    if ($column === '') return '1=1';
    $prefix = $alias !== '' ? $alias.'.' : '';
    return $prefix.'`'.str_replace('`', '', $column).'`=1';
}

/**
 * Match the license ordering column used by the product resources admin table.
 */
function price_sort_column(): ?string {
    static $detected = false;
    if ($detected !== false) return $detected;
    $detected = null;
    try {
        $names = db()->query('SHOW COLUMNS FROM csSoftPrices')->fetchAll(PDO::FETCH_COLUMN);
        foreach (['OrderIndex','SortOrder','SortIndex','Position','OrderNum','OrderID','Sort','Order'] as $candidate) {
            foreach ($names as $name) {
                if (strcasecmp((string)$name, $candidate) === 0) return $detected = (string)$name;
            }
        }
        foreach ($names as $name) {
            if (in_array(strtolower((string)$name), ['id','softproductid'], true)) continue;
            if (preg_match('/(order|sort|position|index)/i',(string)$name)) return $detected = (string)$name;
        }
    } catch (Throwable) {}
    return null;
}

function cart_add_price(int $priceId, int $amount = 1): void {
    if ($priceId < 1) throw new InvalidArgumentException('Не выбрана лицензия.');
    $q = db()->prepare('SELECT pr.ID, pr.SoftProductID FROM csSoftPrices pr JOIN csSoftProducts sp ON sp.ID=pr.SoftProductID WHERE pr.ID=? AND sp.IsActive=1 AND '.price_active_condition('pr').' LIMIT 1');
    $q->execute([$priceId]);
    $price = $q->fetch();
    if (!$price) throw new RuntimeException('Вариант лицензии не найден.');
    $cart = cart_get_or_create();
    $q = db()->prepare('SELECT ID FROM cart_items WHERE CartID=? AND PriceID=? LIMIT 1');
    $q->execute([(int)$cart['ID'], $priceId]);
    $itemId = (int)($q->fetchColumn() ?: 0);
    $amount = max(1, min(999, $amount));
    if ($itemId) {
        db()->prepare('UPDATE cart_items SET Amount=LEAST(999,Amount+?) WHERE ID=? AND CartID=?')->execute([$amount, $itemId, (int)$cart['ID']]);
    } else {
        db()->prepare('INSERT INTO cart_items (CartID, ProductID, PriceID, Amount) VALUES (?, ?, ?, ?)')->execute([(int)$cart['ID'], (int)$price['SoftProductID'], $priceId, $amount]);
    }
}

function cart_update_item(int $itemId, int $amount): void {
    $cart = cart_current();
    if (!$cart) return;
    if ($amount <= 0) {
        db()->prepare('DELETE FROM cart_items WHERE ID=? AND CartID=?')->execute([$itemId, (int)$cart['ID']]);
        return;
    }
    $amount = min(999, $amount);
    db()->prepare('UPDATE cart_items SET Amount=? WHERE ID=? AND CartID=?')->execute([$amount, $itemId, (int)$cart['ID']]);
}

function cart_remove_item(int $itemId): void {
    cart_update_item($itemId, 0);
}

function cart_items(?int $cartId = null): array {
    if ($cartId === null) {
        $cart = cart_current();
        if (!$cart) return [];
        $cartId = (int)$cart['ID'];
    }
    $sql = 'SELECT ci.ID,ci.CartID,ci.ProductID,ci.PriceID,ci.Amount,p.Title,p.Price,sp.Name AS ProductName FROM cart_items ci JOIN csSoftPrices p ON p.ID=ci.PriceID AND p.SoftProductID=ci.ProductID JOIN csSoftProducts sp ON sp.ID=ci.ProductID WHERE ci.CartID=? AND sp.IsActive=1 AND '.price_active_condition('p').' ORDER BY sp.Name,p.Title,ci.ID';
    $q = db()->prepare($sql);
    $q->execute([$cartId]);
    return $q->fetchAll();
}

function cart_unavailable_ids(int $cartId, array $items): array {
    $query = db()->prepare('SELECT ID FROM cart_items WHERE CartID=?');
    $query->execute([$cartId]);
    return array_diff($query->fetchAll(PDO::FETCH_COLUMN), array_column($items, 'ID'));
}

function cart_money(float $value): string {
    return number_format($value, (int)round($value * 100) % 100 ? 2 : 0, ',', ' ');
}

function cart_items_total(array $items): float {
    $total = 0.0;
    foreach ($items as $item) $total += (float)$item['Price'] * (int)$item['Amount'];
    return $total;
}

function cart_base_total(?int $cartId = null): float {
    return cart_items_total(cart_items($cartId));
}

function cart_extra_products(): array {
    try {
        return db()->query("SELECT ID,Name,Price FROM csPriceItems WHERE PriceSectionID=7 AND IsActive=1 ORDER BY Price,Name,ID")->fetchAll();
    } catch (Throwable) {
        return [];
    }
}

function cart_extra_product(int $id): ?array {
    if ($id < 1) return null;
    $q = db()->prepare('SELECT ID,Name,Price FROM csPriceItems WHERE ID=? AND PriceSectionID=7 AND IsActive=1 LIMIT 1');
    $q->execute([$id]);
    return $q->fetch() ?: null;
}

function cart_total_with_options(array $items, int $delivery, ?array $extra): float {
    $total = cart_items_total($items);
    if ($delivery === 1) $total += CART_COURIER_FEE;
    if ($extra) $total += (float)$extra['Price'];
    return round($total, 2);
}

function cart_checkout_total(array $cart): float {
    $extra = cart_extra_product((int)($cart['ExtraProduct'] ?? 0));
    return cart_total_with_options(cart_items((int)$cart['ID']), (int)($cart['Delivery'] ?? 0), $extra);
}

function cart_total(?int $cartId = null): float {
    if ($cartId !== null) return cart_base_total($cartId);
    $cart = cart_current();
    return $cart ? cart_checkout_total($cart) : 0.0;
}

function cart_clear_cookies(): void {
    $options = cart_cookie_options();
    $options['expires'] = time() - 3600;
    setcookie('cartID', '', $options);
    setcookie('cartCode', '', $options);
    unset($_COOKIE['cartID'], $_COOKIE['cartCode']);
}
