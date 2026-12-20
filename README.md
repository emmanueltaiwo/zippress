# ZipPress

A hydraulic press for your files. Turn the dial, squeeze a batch into a real ZIP, then tear off the receipt. Everything runs in your browser.

[**Try ZipPress**](https://zippress.emmanueltaiwo.dev/) · [Download the offline app](https://zippress.emmanueltaiwo.dev/ZipPress.html) · [MIT license](LICENSE)

[![ZipPress before and after turning five files into a ZIP parcel with a printed receipt](public/zippress-social.png)](https://zippress.emmanueltaiwo.dev/)

## Using the press

Open [ZipPress](https://zippress.emmanueltaiwo.dev/) or the downloaded HTML file and push **Compress** to try the five sample files. Drop your own files onto the page or use **Browse** to replace that kit. Subsequent additions join your current batch.

- Drag the files around the chamber. Click a file, the LCD, or the tray below the press to review the batch, remove files and name your archive.
- Turn the dial, click its scale, scroll over it, or focus it and use the arrow keys. Level 1 favors speed, level 9 favors smaller archives. Enter restores level 6.
- **Cancel** or Escape stops a cycle or a pending folder read and keeps the files in place. Sound can be muted with the speaker button. Reduced motion follows the device setting.
- **Download** or click the parcel to save the ZIP. Drag the parcel horizontally or use the arrow keys to see the other side. Pull down on the printed receipt or click it to tear off a PNG. The roll feeds out another copy.
- **Reset press** reloads the same files for another run. **Clear** empties it. When empty, **Load samples** restores the demo kit. You can also drop a fresh batch on the finished parcel.

## Run from source

Use Node.js 22.13+ or 24 and npm. No database, API keys or backend are required.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npm run test:ui
```

The build writes the web version to `dist/index.html` with adjacent static assets. Serve `dist/` on a static host. Use `dist/ZipPress.html` for a self-contained offline copy with embedded artwork, fonts, code and license notices. The browser must allow JavaScript and a local Blob worker. The browser tests use Playwright Core with Chrome or Chromium. Set `CHROMIUM_PATH` to your browser executable if it is outside the usual macOS and Linux locations.

## How it works

- TypeScript and Vite handle the interface and build. Canvas draws each file from a rendered paper blank. Matter.js handles grabbing, collisions and stacking. A pressure-dependent fold animation gives way to the parcel and a three-step paper feed.
- The dial sets the actual DEFLATE level on the fflate ZIP writer. A dedicated worker reads each input in 1 MiB blocks. Finished output is grouped into Blobs. The press waits for the worker before completing its stroke. The LCD interpolates between the real input and output sizes, and the receipt uses the exact byte counts.
- The sounds come from Web Audio oscillators and filtered noise. The physical controls, colorful file blanks, and 48 parcel angles were modeled and rendered with Blender. All runtime assets are included.
- Files are processed locally. The page uses no uploads, cloud storage, tracking, external fonts or audio services. The originals stay unchanged. Closing or reloading the page clears the batch.

## Limits

This makes lossless, standard ZIP archives. Compressed media and very small inputs may grow. The receipt shows that overhead. The press accepts up to 4,000,000,000 input bytes and 65,534 entries. Memory and browser Blob limits can impose a lower practical limit. Only 14 cards are drawn at once, with the last showing any additional file count. Every listed file goes into the archive.

Browsers that expose drag-and-drop directory entries preserve nested paths. Empty directories are skipped. Duplicate names receive numeric suffixes. Unsafe path components and characters are normalized for extraction. File contents are preserved, without special filesystem permissions or extended metadata. The sample PNG and resulting ZIP sizes can vary slightly by browser.

## Artwork

The checked-in WebP files are ready to use. To regenerate the hardware, set `BLENDER` to a Blender executable or use the default macOS location. The optional atlas step needs Sharp. From this directory run

```sh
./art/make.sh --final shell key dial head frame pages parcel spin
npm install --no-save --package-lock=false sharp
node art/atlas.mjs
```

## License

ZipPress is open source under the [MIT License](LICENSE). Built by [Emmanuel Taiwo](https://github.com/emmanueltaiwo).

See [third-party notices](THIRD-PARTY.txt) for the dependencies. The project includes Inter and Space Mono under the SIL Open Font License, plus fflate and Matter.js under MIT. The build copies their full license notices to `dist/THIRD-PARTY.txt` and embeds them in the single-file edition.
