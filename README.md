# Card Scanner

Live camera scanner and collection tracker for Pokemon TCG cards. It runs entirely in the browser, with no ads, accounts or fees.

## How recognition works

1. Tapping Snap takes three quick frames from the live rear camera (`scanner.js`). The search runs afterwards in `worker.js`, so the phone does not have to be held still. Auto scan, which reads the live view without a tap, can be switched on.
2. OpenCV finds the card outline, and the card is cropped and straightened.
3. The picture is matched against an index of official card images (`data/index.bin`).
4. The photo is lined up exactly with the closest official image, then the closest printings are compared in detail with their official images, which separates reprints and languages.
5. A small neural network (`data/number.onnx`) reads the printed collector number. It decides when pictures alone cannot.
6. A clear match is shown with its price, and it is saved when you tap Add card. Anything else goes to "Not recognised" for review.

The camera cannot tell the finish (normal, holo or reverse holo) reliably. The most common finish is assumed, marked as assumed, and can be changed with one tap.

## Data

- Card data, images and prices: [TCGdex](https://tcgdex.dev). Prices are TCGplayer market prices (USD) and Cardmarket trends (EUR).
- Some missing images: pokemontcg.io.
- Exchange rates: fawazahmed0/currency-api through jsDelivr.

The collection is stored in the browser (IndexedDB). Use Settings, Save backup to keep a copy.

## Updating the card index

The "Update card index" workflow runs weekly and adds new cards. By hand: `npm install sharp && node tools/build-index.js`.

Pokemon and all card images belong to their owners. This is a personal, non-commercial project.

OpenCV.js (`vendor/`) is Apache-2.0 licensed.

## Android app

`android/` holds a small Android app that opens the site full screen. It gets site updates by itself, so a new APK is needed only when the files in `android/` change. Build it with `android/build.sh`.
