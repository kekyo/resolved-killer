# resolved-killer

![resolved-killer](./images/resolved-killer-120.png)

[![Project Status: Active – The project has reached a stable, usable state and is being actively developed.](https://www.repostatus.org/badges/latest/active.svg)](https://www.repostatus.org/#active)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/resolved-killer.svg)](https://www.npmjs.com/package/resolved-killer)

---

## What is this?

This is the essential item for the brave soul who can only sleep at night because they’ve been overthinking the question:

- "Why do I need 'resolved' when 'integrity' is already in package-lock.json?"

---

## Installation

Install in `devDepencencies`:

```bash
npm install -D resolved-killer
```

Or install CLI globally:

```bash
npm install -g resolved-killer
```

Next, add the CLI to your `package.json`:

```json
{
  "scripts": {
    "dependencies": "reskill"
  }
}
```

And run `npm install` to raise the killer:

```bash
npm install
```

### Usage

```bash
$ reskill --help
resolved-killer
Copyright (c) Kouji Matsui (@kekyo@mi.kekyo.net)
https://github.com/kekyo/resolved-killer
License: Under MIT

Usage: reskill [options] [package-lock.json]

Options:
  -f, --force  Remove resolved fields even when integrity is missing.
  -?, --help   Show this usage.
```

---

## License

Under MIT.
