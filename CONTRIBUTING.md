# Contributing to UptimeHMI

Thank you for considering a contribution.

> **By opening a pull request you accept the contributor terms and agree to follow the rules on this page.** Opening the pull request is the acceptance; you do not sign anything else. If you do not agree, please do not open one. If a company owns your work, [the company signs once first](#opening-a-pull-request-is-the-acceptance).

What that means in practice:

- **You keep the ownership** of your work and may use it anywhere else.
- **We may publish and sell it.** UptimeHMI is free under the AGPL. A commercial license is not offered at the moment. If one comes later, your work may be part of it.
- **You are not paid** for a contribution, now or if UptimeHMI is sold later.
- **Your work also stays free.** It stays available under the open-source license that applied on the day you sent it.

## Before you contribute

Read [LICENSE-NOTES.md](docs/LICENSE-NOTES.md) and the contributor terms that apply to you:

- [CONTRIBUTOR-TERMS.md](docs/CONTRIBUTOR-TERMS.md) if you contribute as an individual
- [COMPANY-CONTRIBUTOR-TERMS.md](docs/COMPANY-CONTRIBUTOR-TERMS.md) if a company or other legal entity owns the work

UptimeHMI is open source under `AGPL-3.0-or-later`. You still own the work you send. You may keep using it in your own projects. Sending it here lets the owner put it into UptimeHMI and deliver UptimeHMI to customers under the public AGPL release, a paid commercial license, or both. The contribution stays available under the public license that applied on the arrival date. You do not have to support the change after merge, and merge does not create wages or royalties.

Plant projects built with UptimeHMI — screens, mappings, recipes, and installed widget folders — are the author's work under [PROJECT-CONTENT.md](docs/PROJECT-CONTENT.md). They are not contributions unless they are sent to this repository to be merged.

Issue reports, questions, and design discussion are not contributions unless they include code or other material meant to be merged.

## Opening a pull request is the acceptance

Once you create a pull request, you agree to the contributor terms and the contribution rules. Opening the pull request is the acceptance. Individual contributors complete that acceptance by opening the pull request. They do not email the company form.

Read the terms that apply to you before you open the pull request. The pull request template in [`.github/pull_request_template.md`](.github/pull_request_template.md) restates the same rule.

Company-owned work uses [COMPANY-CONTRIBUTOR-TERMS.md](docs/COMPANY-CONTRIBUTOR-TERMS.md). A person who can bind the company signs that document once and emails it to support@uptimehmi.com. After that, staff open a pull request. Opening the pull request accepts the company terms for the commits in that pull request.

## How to send a change

Outside contributors work from a fork. This repository does not take topic branches from contributors.

1. Fork [UptimeHMI/UptimeHMI](https://github.com/UptimeHMI/UptimeHMI) to your own GitHub account.
2. Clone your fork. Create a topic branch on that fork. Do not put the change on `main` of the fork.
3. Push the topic branch to your fork.
4. Open a pull request from that fork branch into `main` of UptimeHMI/UptimeHMI. Add a short description of the change and why it is needed.

Do not create a branch on UptimeHMI/UptimeHMI. Do not push to this repository. Contributors do not have write access here, so a push of a new branch will be rejected. Keep the work on your fork until a maintainer merges the pull request.

## Platform

UptimeHMI is built for Windows only for now, so test your change on Windows. macOS and Linux support is on the [roadmap](docs/ROADMAP.md). Changes that help it along are welcome; ask in an issue first.

## What to send

- Open an issue for bugs and feature ideas.
- For code or documentation, follow the fork steps above and open a pull request against `main`.
- Keep the change focused.
- Leave secrets, customer data, and credentials out of the repository.
- Follow the numbered considerations in the pull request template.

## Third-party code

If you include material from another project, say so in the pull request and keep that material's license notice. The material must be usable both in the public AGPL tree and in a commercial UptimeHMI product.

## Questions

Product information: https://uptimehmi.com/
