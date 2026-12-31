<?php
require __DIR__.'/includes/layout.php';
require __DIR__.'/../app/order_compat.php';
require __DIR__.'/../app/cart.php';

$id=(int)($_GET['id']??0);$row=null;$cartRow=null;$items=[];$extra=null;
$statusColumn=order_first_column(['Status','OrderStatus']);
$processedColumn=order_first_column(['IsProcessed','Processed','IsComplete']);
$adminCommentColumn=order_first_column(['AdminComment','ManagerComment','CommentAdmin']);

function order_admin_field_label(string $field): string {
    $labels=[
        'Organization'=>'Организация',
        'LegalAddress'=>'Юридический адрес',
        'PostAddress'=>'Почтовый адрес',
        'INN'=>'ИНН',
        'KPP'=>'КПП',
        'OKPO'=>'ОКПО',
        'OKONH'=>'ОКОНХ',
        'BIK'=>'БИК',
        'Bank'=>'Банк',
        'RAccount'=>'Расчётный счёт',
        'KAccount'=>'Корреспондентский счёт',
        'Fax'=>'Факс',
        'Phone'=>'Телефон',
        'Email'=>'E-mail',
        'LastName'=>'Фамилия',
        'FirstName'=>'Имя',
        'MiddleName'=>'Отчество',
        'WhereFrom'=>'Как узнали о нас',
        'Comments'=>'Комментарий',
        'Status'=>'Статус',
        'OrderStatus'=>'Статус',
        'IsProcessed'=>'Обработан',
        'Processed'=>'Обработан',
        'IsComplete'=>'Завершён',
        'AdminComment'=>'Комментарий менеджера',
        'ManagerComment'=>'Комментарий менеджера',
        'CommentAdmin'=>'Комментарий менеджера',
    ];
    return $labels[$field]??'Дополнительный реквизит';
}

$newOrder=false;
$loadError=false;
try {
    $q=db()->prepare('SELECT * FROM csOrdersV15 WHERE ID=?');
    $q->execute([$id]);
    $row=$q->fetch();
    if ($row) {
        $newOrder=true;
        $cartRow=json_decode($row['OrderSnapshot'],true,32,JSON_THROW_ON_ERROR);
        if (($cartRow['version']??0)!==1 || empty($cartRow['items']) || $cartRow['TotalSum']!==$row['TotalSum']) {
            throw new RuntimeException();
        }
        $items=$cartRow['items'];
        $extra=$cartRow['extra'];
        unset($row['CartID'],$row['OrderSnapshot']);
    } else {
        $q=db()->prepare('SELECT * FROM csOrders WHERE ID=?');
        $q->execute([$id]);
        $row=$q->fetch();
        if ($row) {
            $cq=db()->prepare('SELECT * FROM cart WHERE IsOrdered=? LIMIT 1');
            $cq->execute([$id]);
            $cartRow=$cq->fetch();
            if ($cartRow) {
                $items=cart_items((int)$cartRow['ID']);
                $extra=cart_extra_product((int)($cartRow['ExtraProduct']??0));
            }
        }
    }
} catch(Throwable) {
    $row=null;
    $loadError=true;
}
$shipping=cart_money((float)($cartRow['DeliveryPrice']??CART_COURIER_FEE));
if($row && $_SERVER['REQUEST_METHOD']==='POST'){
 csrf_check();$updates=[];$params=[];
 if($statusColumn){$updates[]='`'.$statusColumn.'`=?';$params[]=order_db_text(trim((string)($_POST['status']??'')));}
 if($processedColumn){$updates[]='`'.$processedColumn.'`=?';$params[]=isset($_POST['processed'])?1:0;}
 if($adminCommentColumn){$updates[]='`'.$adminCommentColumn.'`=?';$params[]=order_db_text(trim((string)($_POST['admin_comment']??'')));}
 $table=$newOrder?'csOrdersV15':'csOrders';
 if($updates){$params[]=$id;db()->prepare('UPDATE '.$table.' SET '.implode(',',$updates).' WHERE ID=?')->execute($params);}redirect('order-view.php?id='.$id);
}

admin_header('Заказ #'.$id);
?>
<div class="card">
<?php if($loadError): ?><p>Не удалось прочитать заказ. Требуется проверка.</p><?php elseif(!$row): ?><p>Заказ не найден.</p><?php else: ?>
<div class="section-title"><div><h2 style="margin:0">№ <?=aesc((string)($row['OrderNumber']??$id))?></h2><div class="muted"><?php $d=(int)($row['OrderDate']??0);echo $d?date('d.m.Y H:i',$d):''; ?></div></div><strong><?=cart_money((float)($row['TotalSum']??0))?> ₽</strong></div>

<?php if(!$newOrder): ?><p class="muted">Архивный заказ. Итог сохранён при оформлении. Доступные позиции и их цены показаны по текущему каталогу и могут отличаться от первоначальных.</p><?php endif; ?>
<?php if($cartRow): ?>
<style>
.order-summary-grid{align-items:stretch}
.order-summary-grid>.card{margin-top:0;min-height:92px;display:flex;flex-direction:column;justify-content:center}
.order-items-table,.order-details-table{table-layout:fixed}
.order-items-table tbody td{font-weight:700}
.order-details-table td{font-weight:700}
</style>
<div class="grid order-summary-grid" style="margin:20px 0"><div class="card"><div class="muted">Тип заказа</div><b><?=((int)($cartRow['zType']??0)===1)?'Физическое лицо':'Организация'?></b></div><div class="card"><div class="muted">Доставка</div><b><?=((int)($cartRow['Delivery']??0)===1)?'Курьерская — '.$shipping.' ₽':'Почта РФ — бесплатно'?></b></div><div class="card"><div class="muted">Дополнительно</div><b><?=$extra?aesc(a_legacy((string)$extra['Name'])):'Не выбрано'?></b><?php if($extra): ?><div class="muted"><?=cart_money((float)$extra['Price'])?> ₽</div><?php endif; ?></div></div><?php endif; ?>

<?php if($items): ?><h3>Состав заказа</h3><div class="table-wrap"><table class="table order-items-table"><colgroup><col style="width:28%"><col style="width:30%"><col style="width:14%"><col style="width:10%"><col style="width:18%"></colgroup><thead><tr><th>Продукт</th><th>Лицензия</th><th>Цена</th><th>Кол-во</th><th>Сумма</th></tr></thead><tbody><?php foreach($items as $item): ?><tr><td><?=aesc(a_legacy((string)$item['ProductName']))?></td><td><?=aesc(a_legacy((string)$item['Title']))?></td><td><?=cart_money((float)$item['Price'])?> ₽</td><td><?=(int)$item['Amount']?></td><td><?=cart_money((float)($item['LineTotal']??($item['Price']*$item['Amount'])))?> ₽</td></tr><?php endforeach; ?><?php if((int)($cartRow['Delivery']??0)===1): ?><tr><td colspan="4">Курьерская доставка</td><td><?=$shipping?> ₽</td></tr><?php endif; ?><?php if($extra): ?><tr><td colspan="4"><?=aesc(a_legacy((string)$extra['Name']))?></td><td><?=cart_money((float)$extra['Price'])?> ₽</td></tr><?php endif; ?></tbody></table></div><?php endif; ?>

<?php if($statusColumn||$processedColumn||$adminCommentColumn): ?><form method="post" style="margin:24px 0"><input type="hidden" name="_csrf" value="<?=aesc(csrf_token())?>"><div class="form-grid"><?php if($statusColumn): ?><div class="field"><label>Статус</label><input class="input" name="status" value="<?=aesc(a_legacy((string)($row[$statusColumn]??'')))?>"></div><?php endif; ?><?php if($processedColumn): ?><div class="field"><label>Обработка</label><label><input type="checkbox" name="processed" <?=!empty($row[$processedColumn])?'checked':''?>> Заказ обработан</label></div><?php endif; ?><?php if($adminCommentColumn): ?><div class="field full"><label>Комментарий менеджера</label><textarea class="textarea" rows="4" name="admin_comment"><?=aesc(a_legacy((string)($row[$adminCommentColumn]??'')))?></textarea></div><?php endif; ?></div><div class="actions" style="margin-top:16px"><button class="btn primary" type="submit">Сохранить состояние</button></div></form><?php endif; ?>

<h3>Реквизиты заказа</h3><div class="table-wrap"><table class="table order-details-table"><colgroup><col style="width:28%"><col style="width:72%"></colgroup><tbody><?php foreach($row as $k=>$v): if(in_array($k,['ID','OrderNumber','OrderDate','TotalSum','ProductID','PriceID','Amount'],true))continue; ?><tr><th><?=aesc(order_admin_field_label((string)$k))?></th><td><?=nl2br(aesc(a_legacy((string)$v)))?></td></tr><?php endforeach; ?></tbody></table></div>
<?php endif; ?><div class="actions" style="margin-top:16px"><a class="btn" href="orders.php">← К списку</a></div></div>
<?php admin_footer();
