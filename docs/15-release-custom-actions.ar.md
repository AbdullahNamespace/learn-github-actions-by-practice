🌐 [English](15-release-custom-actions.md) · **العربية**

# 15 — Release · Docker · GHCR

> الملف: [`15-release.yml`](../.github/workflows/15-release.yml)

**الهدف:** تشغيل Docker داخل الـ workflows، ونشر صورة، وإنشاء Release من tag، وكتابة action خاص بك.

```
 github_env_job ─┐
 docker_test_job ┤
 custom_action_job ┤
 build_and_push ─┴─► test_image ─► release (عند tag فقط) ─┐
                                                          └─► notify_failure (عند الفشل)
```

## Docker داخل الـ workflows

| الاستخدام           | الصيغة                          | النتيجة                     |
| ------------------- | ------------------------------- | --------------------------- |
| step داخل حاوية     | `uses: docker://alpine:3`       | خطوة واحدة تعمل داخل الصورة |
| job كامل داخل حاوية | `container: { image: node:24 }` | كل الخطوات داخل الصورة      |

## البناء والرفع

```yaml
permissions:
  packages: write # مطلوبة للرفع إلى GHCR
steps:
  - uses: docker/login-action@v4
    with:
      registry: ghcr.io
      username: ${{ github.actor }}
      password: ${{ secrets.GITHUB_TOKEN }}
  - uses: docker/build-push-action@v7
    with:
      push: true
      tags: |
        ghcr.io/<owner>/<image>:latest
        ghcr.io/<owner>/<image>:${{ github.sha }}
```

- اسم الصورة بحروف **صغيرة** (`${GITHUB_REPOSITORY_OWNER,,}`).
- ضع الوسم `latest` **و**`sha` الـ commit ليبقى كل بناء قابلًا للتتبع.
- **Docker Hub اختياري.** يستخدم أسرار `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN` (access token لا كلمة المرور). الـ workflow يحوّل السر إلى متغير بيئة ويتخطى هذه الخطوات إن لم يوجد:

```yaml
env:
  HAS_DOCKERHUB: ${{ secrets.DOCKERHUB_USERNAME != '' }}
steps:
  - if: env.HAS_DOCKERHUB == 'true'
    uses: docker/login-action@v4
```

> لا يمكن استخدام `secrets` مباشرة في `if` الخاص بالخطوة، لذلك نمرّره عبر `env` أولًا.

## مخرجات الـ Job

`build_and_push` يعرض اسم الصورة و`test_image` يقرؤه:

```yaml
outputs:
  image_name: ${{ steps.meta.outputs.image_name }}
# المستهلِك
env:
  IMAGE: ${{ needs.build_and_push.outputs.image_name }}:${{ github.sha }}
```

## Smoke test

اسحب الصورة، شغّلها، ثم نفّذ `curl -f`. استخدم `--retry` بدل `sleep` ثابت، فينتظر الاختبار بقدر حاجة الحاوية فقط:

```bash
curl -f --retry 5 --retry-delay 1 --retry-connrefused http://localhost:8080
```

والتنظيف بـ `if: always()` ليُحذف الحاوية حتى عند الفشل.

## Tag ← Release

```yaml
on:
  push:
    tags: ['v*']
# job
if: startsWith(github.ref, 'refs/tags/v')
permissions: { contents: write }
run: gh release create "$TAG" --generate-notes
```

للتشغيل: `git tag v1.0.0 && git push origin v1.0.0`.

## إشعار الفشل

`needs: [...]` مع `if: failure()` يعمل فقط عند فشل job سابق. تصل الرسالة إلى Slack عبر `SLACK_WEBHOOK_URL`، وتُتخطى الخطوة إن لم يُضف هذا السر.

## Action مخصص (JavaScript)

[`.github/actions/hello-custom`](../.github/actions/hello-custom/action.yml): بلا اعتماديات وبلا خطوة بناء.

```yaml
# action.yml
name: Hello Custom
description: Greets someone and returns the greeting as an output
inputs:
  who-to-greet:
    description: Name of the person to greet
    default: Hero
outputs:
  greeting:
    description: The greeting message
runs:
  using: node24
  main: index.js
```

```js
// index.js
const fs = require('node:fs');

const who = (process.env['INPUT_WHO-TO-GREET'] || 'Hero').replace(
  /[\r\n]+/g,
  ' ',
);
fs.appendFileSync(process.env.GITHUB_OUTPUT, `greeting=Hello, ${who}!\n`);
```

المدخلات تصل كـ `INPUT_<NAME>`، والمخرجات تُلحق بملف `GITHUB_OUTPUT`. أزل الأسطر الجديدة من المدخلات حتى لا تحقن مخرجات إضافية.

| النوع                                        | المنطق في       | البدء | اختره عندما                 |
| -------------------------------------------- | --------------- | ----- | --------------------------- |
| Composite ([09](09-composite-actions.ar.md)) | خطوات workflow  | فوري  | ربط خطوات موجودة            |
| JavaScript                                   | Node (`node24`) | سريع  | منطق حقيقي، استدعاء APIs    |
| Docker                                       | أي لغة          | أبطأ  | بيئة/أدوات خاصة (Linux فقط) |

## Actions الطرف الثالث وSelf-hosted runners

- **Marketplace:** متجر GitHub للـ actions التي ينشرها الآخرون (مثل `docker/login-action`).
- **Third-party action:** أي action من خارج `actions/*` هو كود غير موثوق يعمل بصلاحيات الـ job. ثبّته بـ **SHA كامل** لا بـ tag قابل للتحريك:

  ```yaml
  - uses: owner/repo@<full-commit-sha> # v1.2.3
  ```

  ويُبقي Dependabot الـ SHA والتعليق محدّثين معًا.

- **Self-hosted runner:** `runs-on: self-hosted` يشغّل الـ job على جهازك، وأنت مسؤول عن صيانته وأمانه. لا تستخدمه مع مستودع عام يقبل PRs من غرباء، لأن كودهم قد يعمل على جهازك.

## Dependabot

[`.github/dependabot.yml`](../.github/dependabot.yml) يفتح PRs أسبوعية لتحديث إصدارات الـ actions (في الـ workflows **والـ actions المحلية**) وحزم npm. التحديثات الصغيرة (minor وpatch) تُجمَّع في PR واحد لتقليل الضجيج، بينما **التحديثات الكبيرة (major) تأتي في PRs منفصلة** لتراجع كل تغيير قد يكسر شيئًا على حدة.

## فخاخ شائعة

- حرف كبير في اسم الصورة ← فشل الرفع.
- غياب `packages: write` ← 403 عند الرفع.
- `COPY . .` للمستودع كله يضع `.git` والكود داخل الصورة. انسخ ما تحتاجه فقط.
- غياب أسرار Docker Hub أو Slack ← تُتخطى خطوتاهما تلقائيًا (اختياريتان).
- حزم GHCR **خاصة** افتراضيًا: `docker pull` محليًا يحتاج `docker login ghcr.io` بـ PAT فيه `read:packages`، أو اجعل الحزمة Public من إعداداتها.
- استخدام `fs` بدون `require` في JS action ← `ReferenceError`.

## تمرين

ادفع tag باسم `v0.1.0` وراقب ظهور الـ Release، واسحب الصورة من GHCR محليًا (انتبه لملاحظة الـ visibility أعلاه)، وغيّر `who-to-greet` وأعد التشغيل.

⬅️ [14 — OIDC](14-oidc.ar.md)
