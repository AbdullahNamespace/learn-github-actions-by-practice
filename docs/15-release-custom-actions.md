🌐 **English** · [العربية](15-release-custom-actions.ar.md)

# 15 — Release · Docker · GHCR

> Workflow: [`15-release.yml`](../.github/workflows/15-release.yml)

**Goal:** run Docker in workflows, publish an image, cut a Release from a tag, and write your own action.

```
 github_env_job ─┐
 docker_test_job ┤
 custom_action_job ┤
 build_and_push ─┴─► test_image ─► release (tags only) ─┐
                                                         └─► notify_failure (on failure)
```

## Docker in workflows

| Use                    | Syntax                          | Result                           |
| ---------------------- | ------------------------------- | -------------------------------- |
| Step in a container    | `uses: docker://alpine:3`       | one step runs inside the image   |
| Whole job in container | `container: { image: node:24 }` | every step runs inside the image |

## Build & push

```yaml
permissions:
  packages: write # required to push to GHCR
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

- Image names must be **lowercase** (`${GITHUB_REPOSITORY_OWNER,,}`).
- Tag with `latest` **and** the commit SHA, so every build stays traceable.
- **Docker Hub is optional.** It uses the `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN` secrets (an access token, not your password). The workflow converts the secret to an env var and skips those steps when it's missing:

```yaml
env:
  HAS_DOCKERHUB: ${{ secrets.DOCKERHUB_USERNAME != '' }}
steps:
  - if: env.HAS_DOCKERHUB == 'true'
    uses: docker/login-action@v4
```

> `secrets` can't be used directly in a step's `if`, so we pass it through `env` first.

## Job outputs

`build_and_push` exposes the image name; `test_image` reads it:

```yaml
outputs:
  image_name: ${{ steps.meta.outputs.image_name }}
# consumer
env:
  IMAGE: ${{ needs.build_and_push.outputs.image_name }}:${{ github.sha }}
```

## Smoke test

Pull the image, run it, then `curl -f` it. Use `--retry` instead of a fixed `sleep`, so the test waits only as long as the container needs:

```bash
curl -f --retry 5 --retry-delay 1 --retry-connrefused http://localhost:8080
```

Cleanup with `if: always()` so the container is removed even on failure.

## Tag → Release

```yaml
on:
  push:
    tags: ['v*']
# job
if: startsWith(github.ref, 'refs/tags/v')
permissions: { contents: write }
run: gh release create "$TAG" --generate-notes
```

Trigger it: `git tag v1.0.0 && git push origin v1.0.0`.

## Failure notification

`needs: [...]` + `if: failure()` runs only when a previous job failed. The message reaches Slack via `SLACK_WEBHOOK_URL`, and the step is skipped if that secret isn't set.

## Custom action (JavaScript)

[`.github/actions/hello-custom`](../.github/actions/hello-custom/action.yml): no dependencies, no build step.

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

Inputs arrive as `INPUT_<NAME>`; outputs are appended to `GITHUB_OUTPUT`. Strip newlines from inputs so they can't inject extra outputs.

| Type                                      | Logic in        | Startup | Choose when                        |
| ----------------------------------------- | --------------- | ------- | ---------------------------------- |
| Composite ([09](09-composite-actions.md)) | workflow steps  | none    | gluing existing steps              |
| JavaScript                                | Node (`node24`) | fast    | real logic, API calls              |
| Docker                                    | any language    | slower  | special runtime/tools (Linux only) |

## Third-party actions & self-hosted runners

- **Marketplace:** GitHub's store of actions published by others (e.g. `docker/login-action`).
- **Third-party action:** anything outside `actions/*` is untrusted code running with your job's permissions. Pin it to a **full commit SHA**, not a movable tag:

  ```yaml
  - uses: owner/repo@<full-commit-sha> # v1.2.3
  ```

  Dependabot keeps both the SHA and the comment up to date.

- **Self-hosted runner:** `runs-on: self-hosted` runs the job on your own machine, and you maintain and secure it. Don't use it on a public repo that accepts PRs from strangers: their code could run on your machine.

## Dependabot

[`.github/dependabot.yml`](../.github/dependabot.yml) opens weekly PRs to update action versions (workflows **and** local actions) and npm packages. Minor and patch updates are grouped into one PR to cut noise, while **major updates come in separate PRs** so you can review each breaking change on its own.

## Pitfalls

- Uppercase in the image name → push fails.
- Missing `packages: write` → 403 on push.
- `COPY . .` of the whole repo puts `.git` and source inside the image. Copy only what you need.
- Docker Hub / Slack secrets missing → those steps are skipped automatically (they are optional).
- GHCR packages are **private** by default: a local `docker pull` needs `docker login ghcr.io` with a PAT that has `read:packages`, or set the package's visibility to Public.
- `fs` used without `require` in a JS action → `ReferenceError`.

## Exercise

Push a `v0.1.0` tag and watch the Release appear; pull the image from GHCR locally (see the visibility note above); change `who-to-greet` and re-run.

⬅️ [14 — OIDC](14-oidc.md)
