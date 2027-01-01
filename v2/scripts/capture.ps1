# Optional one-time import for a fresh checkout. No order forms or download endpoints.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
if(Test-Path .local/reference){throw 'A local reference already exists. Use a separate checkout for a new capture.'}
$null=New-Item -ItemType Directory -Force -Path .local/reference
$refer=(Resolve-Path .local/reference).Path
$pages=@('','products.php','product.php?id=10','news.php','contacts.php','support.php','product.php?id=5','product.php?id=6','product.php?id=12','product.php?id=13','product.php?id=15','product.php?id=27','product.php?id=28')
foreach($path in $pages){
 $out=if ($path) { ($path.Replace('product.php?id=','product-').Replace('.php','')+'.html') }else{'index.html'}
 $res=Invoke-WebRequest -Uri ("https://www.ciritas.ru/"+$path) -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 15
 $body=[Text.Encoding]::UTF8.GetString($res.RawContentStream.ToArray()) -replace '(?is)<input\s+[^>]*name=["'']_csrf["''][^>]*>','' -replace '(?is)<script(?![^>]*application/ld\+json).*?</script>','' -replace '(?is)<noscript>.*?</noscript>',''
 if ($body -match 'name="_csrf"|PHPSESSID') {throw 'Unexpected protected field'}
 [IO.File]::WriteAllText((Join-Path $refer $out),$body,[Text.UTF8Encoding]::new($false))
 Write-Output "$out $($res.StatusCode)"
}
$null=New-Item -ItemType Directory -Force -Path .local/media, .local/legacy
$base=(Resolve-Path .local/media).Path
$images=& node scripts/image-list.mjs
if ($LASTEXITCODE) {throw 'Invalid image references'}
$count=0
foreach($url in $images){
 if ($url -cnotmatch '^/(photos|uploads/Images|uploads/Support|ed_files)/[a-zA-Z0-9_.-]+\.(jpg|JPG|png|PNG|gif)$'){throw 'Unexpected media filename'}
 $dst=Join-Path $base $url.TrimStart('/')
 $null=New-Item -ItemType Directory -Force -Path (Split-Path $dst)
 try{
 $reply=Invoke-WebRequest -UseBasicParsing -Uri "https://www.ciritas.ru$url" -MaximumRedirection 0 -TimeoutSec 18
 if ($reply.StatusCode -ne 200 -or $reply.Headers['Content-Type'] -notmatch 'image/(jpeg|png|gif)'){throw 'Not an image'}
 [IO.File]::WriteAllBytes($dst,$reply.RawContentStream.ToArray())
 $count+=1
 }catch{
   if($url -eq '/ed_files/Screen.png' -and [int]$_.Exception.Response.StatusCode -eq 404){
     Write-Warning "Missing legacy image $url"
   }else{throw "Failed to capture $url"}
 }
}
Write-Output "Media OK $count"
foreach($file in @('licenseparams','installparams','registersoft','supportparams')){
  $reply=Invoke-WebRequest -UseBasicParsing -Uri "http://www.ciritas.ru/$file.html" -HttpVersion 1.1 -MaximumRedirection 0 -TimeoutSec 10
  if($reply.StatusCode -ne 200){throw "Unexpected status"}
  [IO.File]::WriteAllBytes((Join-Path (Resolve-Path .local/legacy).Path "$file.html"),$reply.RawContentStream.ToArray())
  [IO.File]::WriteAllText((Join-Path (Resolve-Path .local/legacy).Path "$file.type"),[string]$reply.Headers['Content-Type'])
  Write-Output "$file OK"
}
