# Enigma TV для Samsung Tizen

Бесплатный IPTV-плеер без рекламы. Для просмотра нужен свой плейлист или доступ к провайдеру. Каналы и подписка в комплект не входят.

**[Скачать Enigma TV Test 1.1.1 для Tizen](https://github.com/andrey-vasin/EnigmaTV-Tizen/releases/download/v1.1.1/EnigmaTV-Tizen-1.1.1-unsigned.wgt)** · [Страница сборки](https://github.com/andrey-vasin/EnigmaTV-Tizen/releases/tag/v1.1.1)

Это тестовая сборка. Файл WGT уже собран. Перед установкой его нужно подписать для своего телевизора. Для этого понадобится компьютер с Tizen Studio и учётная запись Samsung. После установки плеер работает на самом телевизоре.

## Совместимость

Проверено на **Samsung UE55JU6510, 2015 год, Tizen 2.3**. На этом телевизоре удалось подключить iLook по ключу, открыть эфир 1920×1080, переключать каналы и пользоваться меню. После перезапуска сохранился выбранный источник. Логотипы и программа передач загрузились. Первая загрузка программы может занять несколько минут.

На этой модели некоторые потоки с пометкой **orig** зависали при запуске. Если это случится, выберите обычный HD или FHD. Работа на Tizen 6.0 и других моделях пока не проверена. Системы Samsung Legacy не поддерживаются. [Как определить платформу по модели телевизора](https://developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html).

## Установка с компьютера под Windows

### 1. Подключите телевизор

1. Установите [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html). В Package Manager добавьте инструменты командной строки, Samsung TV Extension и Samsung Certificate Extension.
2. Подключите компьютер и телевизор к одной локальной сети. Найдите IPv4 компьютера командой **ipconfig** у активного подключения. IP телевизора можно посмотреть в его настройках сети.
3. На телевизоре откройте **Smart Hub → Apps**, наберите **12345**. Включите **Developer Mode**, введите адрес **компьютера** и перезапустите телевизор. На проверенной модели помогло полное отключение питания после выключения.
4. В Tizen Studio откройте **Tools → Device Manager → Remote Device Manager**. Добавьте адрес **телевизора**, порт **26101**, и нажмите **Connect**. [Инструкция Samsung по подключению ТВ](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html).

### 2. Создайте сертификат Samsung

1. В **Tools → Certificate Manager** нажмите **+ → Samsung → TV**. Назовите профиль **EnigmaTV**.
2. Создайте сертификат автора или выберите существующий, если обновляете приложение. Сохраните сертификат автора и пароль для следующих обновлений.
3. Создайте сертификат распространителя с уровнем **Public**. Войдите в Samsung, когда этого попросит мастер. Проверьте, что в списке устройств есть **DUID** вашего телевизора. Это идентификатор ТВ, для которого разрешена установка. [Инструкция Samsung по сертификатам](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html).
4. В Device Manager щёлкните правой кнопкой по телевизору и выберите **Permit to install applications**.

### 3. Подпишите скачанный WGT

Сохраните файл по ссылке вверху страницы в папку **Загрузки**. Откройте PowerShell. Если Tizen Studio или файл находятся в другом месте, поправьте первые две строки. Команды распакуют WGT как ZIP и подпишут его вашим профилем. Исходный файл останется на месте.

~~~powershell
$tools = 'C:\tizen-studio\tools'
$wgt = Join-Path $env:USERPROFILE 'Downloads\EnigmaTV-Tizen-1.1.1-unsigned.wgt'
$sdb = Join-Path $tools 'sdb.exe'
$tizen = Join-Path $tools 'ide\bin\tizen.bat'
$root = Join-Path $env:TEMP ('EnigmaTV-' + [guid]::NewGuid().ToString('N'))
$widget = Join-Path $root 'widget'
$signed = Join-Path $root 'signed'
$ErrorActionPreference = 'Stop'
if ((Get-FileHash -LiteralPath $wgt -Algorithm SHA256).Hash -ne '540e174390f934bf1589dd662dc369e150f642e0b052f8129a521d897e67870b') {
    throw 'Проверьте файл. Нужен исходный WGT версии 1.1.1.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($wgt, $widget)
New-Item -ItemType Directory -Path $signed | Out-Null
& $tizen package -t wgt -s EnigmaTV -o $signed -- $widget
if ($LASTEXITCODE) { throw 'Проверьте профиль EnigmaTV в Certificate Manager.' }
$file = Get-ChildItem -LiteralPath $signed -Filter '*.wgt' -File
if (@($file).Count -ne 1) { throw 'Подписанный WGT не найден.' }
if ($file.Name -ne 'EnigmaTV.wgt') {
    Rename-Item -LiteralPath $file.FullName -NewName 'EnigmaTV.wgt'
}
& $sdb devices
~~~

### 4. Установите и откройте плеер

В том же окне PowerShell скопируйте идентификатор подключённого телевизора из первой колонки вывода **sdb devices**. Подставьте его вместо примера в первой строке. В соседней колонке должно быть **device**.

~~~powershell
$tv = '192.0.2.10:26101'
& $tizen install -s $tv -n EnigmaTV.wgt -- $signed
~~~

Откройте **Smart Hub → Apps → Enigma TV Test**. На проверенном Samsung 2015 года также сработал запуск из PowerShell.

~~~powershell
& $sdb -s $tv shell 0 was_execute E2TVTest01.EnigmaTV
~~~

Если список устройств пуст, проверьте адрес компьютера в Developer Mode и подключение в Device Manager. Если ТВ отклоняет подпись, сверьте DUID в сертификате и повторите **Permit to install applications**. Для установки используйте подписанный **EnigmaTV.wgt** без пробелов в имени. [Справка Samsung по командам](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html).

## Первый запуск

- **iLook** — выберите «Эдем / iLookTV», введите свой ключ в поле «Ключ доступа» и нажмите «Загрузить каналы».
- **M3U** — откройте «Плейлисты M3U», выберите место для списка. Введите ссылку во второе поле «Адрес плейлиста» и нажмите «Загрузить плейлист». Первое поле предназначено для названия.

| Кнопка | Действие |
| --- | --- |
| OK в эфире | Открыть список каналов |
| ↑ или ↓ в списке | Выбрать канал |
| OK на канале в списке | Включить канал |
| Удержание OK в списке | Действия с каналом |
| ← в списке | Категории |
| → в списке | Программа передач, ещё раз → для подробностей |
| Return | Вернуться назад |
| Красная / жёлтая | Программа передач / меню |

## Ограничения тестовой версии

Плеер использует [Samsung AVPlay](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html). Поддержка форматов, звуковых дорожек и субтитров зависит от прошивки. Для перемотки и архива нужна поддержка провайдера. Полная проверка архива на разных провайдерах ещё предстоит. Авторизация Stalker по MAC недоступна.

На старых телевизорах некоторые серверы отклоняют соединение. Для общедоступных логотипов, шаблона списка и программы iLook с cdn.epg.one при сбое HTTPS возможен повтор по HTTP. У этого соединения нет защиты от подмены. Личные ссылки на плейлисты автоматически на HTTP не переводятся.

Нашли ошибку? [Откройте обсуждение в Issues](https://github.com/andrey-vasin/EnigmaTV-Tizen/issues). Укажите модель, версию Tizen, тип источника и действия перед ошибкой. Не прикладывайте ключи, пароли, адрес плейлиста и сертификаты.

## Сборка из кода

Для установки готового WGT этот раздел можно пропустить. Нужны Git, Python 3.11+, Node.js 22 или 24, FFmpeg с поддержкой WebP и PNG, Chrome для тестов. Выполните в пустой рабочей папке в PowerShell.

~~~powershell
git clone --branch v1.1.1 https://github.com/andrey-vasin/EnigmaTV-WebOS.git EnigmaTVWebOS
git clone --branch v1.1.1 https://github.com/andrey-vasin/EnigmaTV-Tizen.git
New-Item -ItemType Directory -Force EnigmaTVWebOS\builds | Out-Null
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/andrey-vasin/EnigmaTV-WebOS/releases/download/v1.1.1/ru.e2tv.webos_1.1.1_all.ipk' -OutFile 'EnigmaTVWebOS\builds\ru.e2tv.webos_1.1.1_all.ipk'
Set-Location EnigmaTV-Tizen
npm.cmd ci --ignore-scripts --no-audit --no-fund
py -B tools/build.py
py -B tools/test.py
~~~

Интерфейс и ресурсы берутся из Enigma TV webOS 1.1.1. Сборка использует фиксированный коммит 5d13bd7cd80805a4aa1f1f4a7aaba13be05d1bd0 и проверяет SHA-256 исходного IPK. Для другого расположения репозитория LG задайте переменную ENIGMA_WEBOS. Служба LG в WGT не входит. Для Tizen 2.3 графика WebP преобразуется в PNG.

Готовый пакет появится в **builds/EnigmaTV-Tizen-1.1.1-unsigned.wgt**. Тесты проверяют содержимое пакета и поведение плеера в Chromium с тестовыми данными и имитацией AVPlay. Подпись, реальные потоки и аппаратное декодирование проверяются на телевизоре.
