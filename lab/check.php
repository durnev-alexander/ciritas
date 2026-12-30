<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' || !getenv('LAB_ADMIN')) exit(2);
function expectLab(bool $ok, string $name): void {
    if (!$ok) throw new RuntimeException('FAIL '.$name);
    echo 'PASS '.$name.PHP_EOL;
}
function localRequest(string $path, int $code, string $cookie='', array $form=[]): array {
    $headers = $cookie === '' ? [] : ['Cookie: '.$cookie];
    if ($form) $headers[]='Content-Type: application/x-www-form-urlencoded';
    $options=['method'=>$form?'POST':'GET', 'header'=>implode("\r\n",$headers),
              'ignore_errors'=>true,'follow_location'=>0,'timeout'=>6];
    if ($form) $options['content']=http_build_query($form);
    $body=file_get_contents('http://127.0.0.1/'.$path,false,stream_context_create(['http'=>$options]));
    expectLab(is_string($body) && str_contains($http_response_header[0]??'', " $code "),$path." HTTP $code");
    $cookieLine='';
    foreach ($http_response_header as $line) {
        if (stripos($line,'Set-Cookie: CIRITAS15LAB=')===0) $cookieLine=trim(substr($line,11));
    }
    return [$body,explode(';',$cookieLine)[0],$cookieLine];
}
foreach (['index.php','products.php','product.php?id=1'] as $url) {
    [$html]=localRequest($url,200);
    expectLab(str_contains($html,'CIRITAS-LAB'),$url.' fixture');
}
$login='admin-modern/login.php';
$list='admin-modern/products.php';
localRequest($list,302);
[$html,$before,$cookie]=localRequest($login,200);
expectLab($before!=='' && stripos($cookie,'httponly')!==false,'HttpOnly');
expectLab(preg_match('~name="_csrf"\s+value="([^"]+)"~',$html,$match)===1,'form token');
[, $after]=localRequest($login,302,$before,['_csrf'=>$match[1],'user'=>'lab','pass'=>getenv('LAB_ADMIN')]);
expectLab($after!=='' && $before!==$after,'session rotation');
[$products]=localRequest($list,200,$after);
expectLab(str_contains($products,'CIRITAS-LAB'),'admin catalog');
localRequest('admin-modern/logout.php',302,$after);
localRequest($list,302,$after);
echo "CIRITAS LAB OK\n";
