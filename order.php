<?php
require __DIR__.'/app/bootstrap.php';
require __DIR__.'/app/order_compat.php';
require __DIR__.'/app/cart.php';
require __DIR__.'/app/order_notifications.php';
require __DIR__.'/includes/layout.php';
if(session_status()!==PHP_SESSION_ACTIVE)session_start();
if(empty($_SESSION['_order_csrf']))$_SESSION['_order_csrf']=bin2hex(random_bytes(24));
$error='';$successId=0;$successNumber=0;$items=[];$cart=null;$total=0.0;$extraProducts=[];
try{$cart=cart_current();$items=cart_items();$extraProducts=cart_extra_products();}catch(Throwable){$error='Не удалось загрузить корзину.';}
if(!$items && !$error){header('Location: cart.php');exit;}

$review=$cart && ($_SESSION['_order_review']??null)===(int)$cart['ID'];
if($_SERVER['REQUEST_METHOD']==='POST' && $error==='' && !$review){
 if(!hash_equals((string)$_SESSION['_order_csrf'],(string)($_POST['_csrf']??'')))$error='Сессия формы устарела. Обновите страницу.';
 else{
  $zType=(int)($_POST['ztype']??0);$delivery=(int)($_POST['delivery']??0);$extraProduct=(int)($_POST['extra_product']??0);
  $organization=trim((string)($_POST['organization']??''));$lastname=trim((string)($_POST['lastname']??''));$firstname=trim((string)($_POST['firstname']??''));$middlename=trim((string)($_POST['middlename']??''));$postaddr=trim((string)($_POST['postaddr']??''));$email=trim((string)($_POST['email']??''));$phone=trim((string)($_POST['phone']??''));
  if(!in_array($zType,[0,1],true) || !in_array($delivery,[0,1],true))$error='Проверьте параметры заказа и доставку.';
  elseif($zType===0 && $organization==='')$error='Для заказа на организацию укажите название организации.';
  elseif($zType===1 && ($lastname===''||$firstname===''))$error='Для заказа на физическое лицо укажите фамилию и имя.';
  elseif($postaddr==='')$error='Укажите почтовый адрес.';
  elseif($email===''&&$phone==='')$error='Укажите телефон или E-mail.';
  elseif($email!==''&&!filter_var($email,FILTER_VALIDATE_EMAIL))$error='Укажите корректный E-mail.';
  else{
   try{
    $values=['OrderDate'=>time(),'ProductID'=>0,'PriceID'=>0,'Amount'=>0,'Organization'=>$organization,'LegalAddress'=>trim((string)($_POST['legaladdr']??'')),'PostAddress'=>$postaddr,'INN'=>trim((string)($_POST['inn']??'')),'KPP'=>trim((string)($_POST['kpp']??'')),'OKPO'=>trim((string)($_POST['okpo']??'')),'OKONH'=>trim((string)($_POST['okonh']??'')),'BIK'=>trim((string)($_POST['bik']??'')),'Bank'=>trim((string)($_POST['bank']??'')),'RAccount'=>trim((string)($_POST['raccount']??'')),'KAccount'=>trim((string)($_POST['kaccount']??'')),'Fax'=>trim((string)($_POST['fax']??'')),'Phone'=>$phone,'Email'=>$email,'LastName'=>$lastname,'FirstName'=>$firstname,'MiddleName'=>$middlename,'WhereFrom'=>trim((string)($_POST['wherefrom']??'')),'Comments'=>trim((string)($_POST['comments']??''))];
    foreach(['Organization','LegalAddress','PostAddress','INN','KPP','OKPO','OKONH','BIK','Bank','RAccount','KAccount','Fax','Phone','Email','LastName','FirstName','MiddleName','WhereFrom','Comments'] as $f)$values[$f]=order_db_text((string)$values[$f]);
    [$successId,$successNumber,$total]=cart_with_write_lock(
        (int)$cart['ID'],
        static fn(array $current) => order_save($current,$values,$zType,$delivery,$extraProduct,(string)($_POST['_quote']??''))
    );
   }catch(OrderNeedsReview){
    $_SESSION['_order_review']=(int)$cart['ID'];
    $review=true;
   }catch(OrderQuoteChanged){
    $error='Состав или цены изменились. Вернитесь в корзину и проверьте заказ перед подтверждением.';
   }catch(OrderAmountTooLarge){
    $error='Сумма превышает лимит онлайн-заказа. Для оформления обратитесь в поддержку.';
   }catch(Throwable){
    $error='Не удалось сохранить заказ. Проверьте корзину и попробуйте снова.';
   }
   if($successId){
    cart_clear_cookies();
    unset($_SESSION['_order_csrf']);
    try{
     $sent=order_send_notification(['number'=>$successNumber,'total'=>$total,'organization'=>$organization,'contact'=>trim($lastname.' '.$firstname.' '.$middlename),'phone'=>$phone,'email'=>$email]);
    }catch(Throwable){
     $sent=false;
    }
    if(!$sent && cfg('mail.enabled',false))error_log('CIRITAS order notification failed order='.$successId);
   }
  }
 }
}
function ov(string $n):string{return htmlspecialchars((string)($_POST[$n]??''),ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
$zTypeValue=(int)($_POST['ztype']??($cart['zType']??0));$deliveryValue=(int)($_POST['delivery']??($cart['Delivery']??0));$extraValue=(int)($_POST['extra_product']??($cart['ExtraProduct']??0));
render_header('Оформление заказа');
?>
<section class="section"><div class="container"><h1>Оформление заказа</h1><p class="lead">Все позиции корзины будут оформлены одним заказом.</p>
<?php if($review): ?>
<div class="form-message error-box">Не удалось подтвердить оформление заказа. Не отправляйте его повторно. <a href="support.php">Свяжитесь с поддержкой</a> для проверки.</div>
<?php elseif($successId): ?><div class="content-card success-box"><h2>Заказ принят</h2><p>Номер заказа: <b>№ <?=htmlspecialchars((string)$successNumber)?></b>.</p><a class="btn btn-primary" href="products.php">Вернуться к продуктам</a></div><?php else: ?>
<?php if($error): ?><div class="form-message error-box"><?=htmlspecialchars($error)?></div><?php endif; ?>
<?php
$baseTotal=cart_items_total($items);
$previewTotal=$baseTotal;
$withCourier=$deliveryValue===1;
if($withCourier) $previewTotal+=CART_COURIER_FEE;
?>
<div class="content-card" data-order-base="<?=round($baseTotal*100)?>">
    <h2>Состав заказа</h2>
    <?php foreach($items as $i): ?>
        <div class="license-row"><span><?=htmlspecialchars(legacy((string)$i['ProductName']))?> — <?=htmlspecialchars(legacy((string)$i['Title']))?> × <?=(int)$i['Amount']?></span><strong><?=cart_money((float)$i['Price']*(int)$i['Amount'])?> ₽</strong></div>
    <?php endforeach; ?>
    <div data-order-fee="<?=CART_COURIER_FEE*100?>" data-field="delivery" data-value="1" <?=$withCourier?'':'hidden'?>>
        <div class="license-row"><span>Курьерская доставка</span><strong><?=cart_money(CART_COURIER_FEE)?> ₽</strong></div>
    </div>
    <?php foreach($extraProducts as $extra):
        $selected=(int)$extra['ID']===$extraValue;
        if($selected) $previewTotal+=(float)$extra['Price'];
    ?>
        <div data-order-fee="<?=round((float)$extra['Price']*100)?>" data-field="extra_product" data-value="<?=(int)$extra['ID']?>" <?=$selected?'':'hidden'?>>
            <div class="license-row"><span><?=htmlspecialchars(legacy((string)$extra['Name']))?></span><strong><?=cart_money((float)$extra['Price'])?> ₽</strong></div>
        </div>
    <?php endforeach; ?>
    <div class="cart-total"><span>Итого</span><strong data-order-total aria-live="polite"><?=cart_money($previewTotal)?> ₽</strong></div>
    <a href="cart.php">← Изменить корзину</a>
</div>
<form class="content-card order-form" method="post"><input type="hidden" name="_csrf" value="<?=htmlspecialchars($_SESSION['_order_csrf'])?>"><input type="hidden" name="_quote" value="<?=order_quote($items,$extraProducts)?>"><h2>Параметры заказа</h2><div class="choice-grid"><label class="choice-card"><input type="radio" name="ztype" value="0" <?=$zTypeValue===0?'checked':''?>><span><b>На организацию</b><small>Заказ оформляется на юридическое лицо.</small></span></label><label class="choice-card"><input type="radio" name="ztype" value="1" <?=$zTypeValue===1?'checked':''?>><span><b>На физическое лицо</b><small>Заказ оформляется на частное лицо.</small></span></label></div>
<h2>Доставка</h2><div class="choice-grid"><label class="choice-card"><input type="radio" name="delivery" value="0" <?=$deliveryValue===0?'checked':''?>><span><b>Почтой РФ</b><small>Бесплатно.</small></span></label><label class="choice-card"><input type="radio" name="delivery" value="1" <?=$deliveryValue===1?'checked':''?>><span><b>Курьерской службой</b><small><?=cart_money(CART_COURIER_FEE)?> ₽.</small></span></label></div>
<?php if($extraProducts): ?><h2>Дополнительно</h2><label class="field"><span>Дополнительный товар / услуга</span><select class="input" name="extra_product"><option value="0">Не выбрано</option><?php foreach($extraProducts as $extra): ?><option value="<?=(int)$extra['ID']?>" <?=$extraValue===(int)$extra['ID']?'selected':''?>><?=htmlspecialchars(legacy((string)$extra['Name']))?> — <?=cart_money((float)$extra['Price'])?> ₽</option><?php endforeach; ?></select></label><?php endif; ?>
<h2>Заказчик</h2><div class="form-grid-public"><label class="field"><span>Организация</span><input class="input" name="organization" maxlength="255" value="<?=ov('organization')?>"></label><label class="field"><span>Почтовый адрес *</span><input class="input" name="postaddr" required maxlength="255" value="<?=ov('postaddr')?>"></label><label class="field"><span>Фамилия</span><input class="input" name="lastname" maxlength="50" value="<?=ov('lastname')?>"></label><label class="field"><span>Имя</span><input class="input" name="firstname" maxlength="50" value="<?=ov('firstname')?>"></label><label class="field"><span>Отчество</span><input class="input" name="middlename" maxlength="50" value="<?=ov('middlename')?>"></label><label class="field"><span>Телефон</span><input class="input" name="phone" maxlength="50" value="<?=ov('phone')?>"></label><label class="field"><span>E-mail</span><input class="input" type="email" name="email" maxlength="100" value="<?=ov('email')?>"></label><label class="field"><span>Как узнали о нас</span><input class="input" name="wherefrom" maxlength="255" value="<?=ov('wherefrom')?>"></label></div><details><summary>Реквизиты организации</summary><div class="form-grid-public" style="margin-top:16px"><label class="field"><span>Юридический адрес</span><input class="input" name="legaladdr" value="<?=ov('legaladdr')?>"></label><label class="field"><span>ИНН</span><input class="input" name="inn" value="<?=ov('inn')?>"></label><label class="field"><span>КПП</span><input class="input" name="kpp" value="<?=ov('kpp')?>"></label><label class="field"><span>ОКПО</span><input class="input" name="okpo" value="<?=ov('okpo')?>"></label><label class="field"><span>ОКОНХ</span><input class="input" name="okonh" value="<?=ov('okonh')?>"></label><label class="field"><span>БИК</span><input class="input" name="bik" value="<?=ov('bik')?>"></label><label class="field"><span>Банк</span><input class="input" name="bank" value="<?=ov('bank')?>"></label><label class="field"><span>Расчётный счёт</span><input class="input" name="raccount" value="<?=ov('raccount')?>"></label><label class="field"><span>Корреспондентский счёт</span><input class="input" name="kaccount" value="<?=ov('kaccount')?>"></label><label class="field"><span>Факс</span><input class="input" name="fax" value="<?=ov('fax')?>"></label></div></details><label class="field"><span>Комментарий</span><textarea class="input" name="comments" rows="5"><?=ov('comments')?></textarea></label><button class="btn btn-primary" type="submit">Оформить заказ</button></form><?php endif; ?></div></section><?php render_footer();
