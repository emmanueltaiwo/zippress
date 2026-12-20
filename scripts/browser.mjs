import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
export const appUrl = pathToFileURL('dist/ZipPress.html').href
export const browser = () =>
  chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/usr/bin/chromium',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium-browser',
      ].find(existsSync),
    headless: true,
    args: ['--disable-background-networking', '--no-first-run', '--disable-features=Translate'],
  })
