# Android-приложение (APK)

Игра упаковывается в APK через Capacitor: тот же клиент (режим сборки `apk`) в WebView,
игра идёт на рабочем сервере (`wss://balda-server-mrp1.onrender.com/ws`). Отдельной платформы нет —
это обычный `web` (гостевой вход, `localStorage`), только адрес сервера зашит.

## Как получить APK

1. На Render в `ALLOWED_ORIGINS` добавьте `https://localhost` (так приложение представляется серверу)
   и перезапустите сервис. Без этого сервер отклонит подключение (в логе «отклонён Origin»).
2. GitHub → Actions → **Android APK** → Run workflow. Через 5–10 минут в разделе Artifacts запуска
   появится `balda-android-debug` (внутри `app-debug.apk`).
3. Скачайте на телефон, откройте файл, разрешите установку из этого источника. Приложение подписано
   отладочным ключом: годится для игры с друзьями, но не для Google Play / RuStore.

Играть вдвоём: один создаёт комнату, второй входит по коду (оба в приложении или один в браузере).

## Локально

```
npm run build:apk
node scripts/check-dist.mjs client/dist/apk apk
cd mobile && npm ci && npx cap sync android
cd android && ./gradlew assembleDebug   # нужны JDK 21 и Android SDK
```

APK: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

## Состав

- `mobile/` — проект Capacitor (`capacitor.config.json`, `appId ru.simaklaw.balda`, схема `https`).
- `mobile/android/` — сгенерированный Android-проект: иконка «Б», `allowBackup=false`.
- `.github/workflows/android-apk.yml` — облачная сборка.
- `client/vite.config.ts` — режим `apk` (`__BALDA_APK__`), `client/src/net/wsUrl.ts` — адрес сервера.

## Для магазина (позже)

Нужен релизный ключ (keystore в секретах репозитория), `assembleRelease`/`bundleRelease`, `versionCode`
в `mobile/android/app/build.gradle`, политика конфиденциальности. Это отдельный шаг.
