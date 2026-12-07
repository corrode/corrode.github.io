# Instrument Sans

Source: [google/fonts, ofl/instrumentsans](https://github.com/google/fonts/tree/830874326c27dfb33a81dc98b5476bd05a961fe6/ofl/instrumentsans), commit `830874326c27dfb33a81dc98b5476bd05a961fe6`.

- `InstrumentSans[wdth,wght].ttf` → `InstrumentSansVariable.woff2`
- `InstrumentSans-Italic[wdth,wght].ttf` → `InstrumentSansVariable-Italic.woff2`

The width axis is pinned to its default with `fonttools varLib.instancer input.ttf wdth=drop -o output.ttf`, then compressed using `woff2_compress output.ttf`. Both fonts retain the full character set and variable weights 400–700.

Fonts are served locally. See `InstrumentSans-OFL.txt` for the SIL Open Font License 1.1.
