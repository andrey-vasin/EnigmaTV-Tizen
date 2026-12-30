# Enigma TV Test для Samsung

Тестовая версия 1.1.1 рассчитана на Samsung Smart TV с Tizen 2.3 модельного года 2015. Примеры серий — JU6600, JU7500, JS8500 и JS9000. Перед установкой сверьте код модели с [таблицей Samsung](https://developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html). Для Samsung Legacy пакет WGT не подходит.

Файл **builds/EnigmaTV-Tizen-1.1.1-unsigned.wgt** содержит приложение до подписания. Телевизору нужен подписанный пакет с разрешением на конкретное устройство. Для первоначальной установки через режим разработчика понадобится компьютер. После установки плеер обращается к провайдеру с телевизора.

## Что доступно

Скины, меню, профили, настройки и логика эфира и архива взяты из Enigma TV webOS 1.1.1. Воспроизведение использует [Samsung AVPlay](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html). Пульт поддерживает стрелки, OK, Return, цифры, цветные кнопки, Guide, Info и управление воспроизведением при наличии клавиш. Громкость остаётся за телевизором. На старых моделях наличие клавиш и набор кодеков зависят от прошивки.

Плейлист и XMLTV загружаются напрямую. Обработка XMLTV и gzip выполняется отдельно от отрисовки интерфейса. Если сервер или телевизор блокирует запросы, требует особый User-Agent либо не поддерживает совместимую версию TLS, источник может не открыться. Портал Stalker с авторизацией по MAC в этой версии недоступен. Его пункт оставлен в общем списке. Доступность перемотки зависит от архива провайдера и формата потока. Набор звуковых дорожек и субтитров определяет AVPlay. Стиль субтитров из меню HTML5 может не применяться.

## Как подписать и установить

1. Установите [Tizen Studio с Samsung TV Extension и Samsung Certificate Extension](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html). Для старых телевизоров используйте доступные инструменты SDK. [Samsung снял с загрузки](https://developer.samsung.com/smarttv/develop/tools/tv-extension/archive.html) прежнее расширение TV Extension 1.0.
2. Компьютер и ТВ подключите к одной локальной сети. Откройте на ТВ Smart Hub → Apps и наберите 12345. Включите Developer Mode, укажите локальный IPv4 компьютера и перезапустите ТВ. [Инструкция Samsung](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html).
3. В Tizen Studio откройте Tools → Device Manager → Remote Device Manager. Добавьте телевизор по его локальному IPv4 и подключитесь к нему. Подтвердите запрос на телевизоре, если появится.
4. В Tools → Certificate Manager создайте профиль **Samsung → TV**, например EnigmaTV. Войдите в свою учётную запись Samsung. Создайте или выберите сертификат автора. Для сертификата распространителя выберите Public и добавьте DUID подключённого телевизора. DUID — идентификатор устройства в SDK. Пароль, сертификат автора и ключи храните вне репозитория и не пересылайте их. [Создание сертификатов](https://developer.samsung.com/smarttv/develop/tools/additional-tools/vscode/creating-certificates.html).
5. В Device Manager щёлкните правой кнопкой мыши по подключённому телевизору или его файловому дереву и выберите Permit to install applications.
6. Распакуйте WGT как ZIP в новую пустую папку. В корне должны быть config.xml, index.html и каталог runtime. В примере ниже папка C:\EnigmaTest содержит только распакованный виджет. Выполняйте команды в PowerShell с доступными командами SDK tizen и sdb. Вместо EnigmaTV подставьте имя своего профиля.

~~~powershell
sdb devices
tizen build-web -- C:\EnigmaTest
tizen package -t wgt -s EnigmaTV -- C:\EnigmaTest\.buildResult
Get-ChildItem -LiteralPath C:\EnigmaTest\.buildResult -Filter *.wgt
~~~

7. В результате подписи должен появиться WGT с author-signature.xml и signature1.xml. Подставьте имя цели из sdb devices вместо TARGET и фактическое имя подписанного файла вместо SIGNED.wgt.

~~~powershell
tizen install -t TARGET -n SIGNED.wgt -- C:\EnigmaTest\.buildResult
~~~

8. Откройте Enigma TV Test в Apps. Укажите свой источник. Проверьте запуск эфира, переключение каналов, возврат из меню, программу передач и архив. [Справка по командам](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html).

## Сборка из кода

Нужны Node.js 22 или 24, Python 3.11+, Git, FFmpeg с поддержкой WebP и PNG, Chrome для тестов и соседний репозиторий EnigmaTVWebOS с исходниками коммита 5d13bd7cd80805a4aa1f1f4a7aaba13be05d1bd0 и исходным файлом builds/ru.e2tv.webos_1.1.1_all.ipk. Для другого расположения укажите путь к репозиторию в ENIGMA_WEBOS. Загрузка кода из рабочей ветки LG исключена. Сборка проверяет SHA256 IPK и использует только файлы приложения без службы LG.

Для Samsung UE55JU6510 графика WebP при сборке переводится в PNG. Значок 117×117 формируется из large.png. В коде Kotlin используется точное 32-битное умножение на JavaScript. Со встроенным Math.imul на этом телевизоре при первом запуске не открывался выбор провайдера.

~~~powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
py tools/build.py
py tools/test.py
~~~

Сборка проверяет синтаксис ES5 каждого скрипта. Тесты читают распакованный WGT, используют искусственные данные, заглушку AVPlay и локальный Chromium с отключёнными современными API и перехватом всех запросов. Это проверка логики приложения. Работа WebKit на телевизоре, подпись, аппаратное декодирование и соединение с реальным провайдером требуют отдельной проверки на устройстве.
