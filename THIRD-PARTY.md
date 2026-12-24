# Third-party software and models

Sutra contains the works below. Each keeps its own licence. The full texts are in the files named in the last column.

## In every download

| Work | By | Licence | Used for | Full text |
|---|---|---|---|---|
| three.js 0.187.0 | three.js authors | MIT | 3D part viewer | top of `parts/three.js` |
| pdf-lib 1.17.1 | Andrew Dillon | MIT | PDF comments | top of `parts/pdf-lib.js` |
| fflate 0.8.4 | Arjun Barrett | MIT | Reading 3MF and ZIP files | top of `main.js` |

## In the download with voice, folder `voice/`

| Work | By | Licence | Changed | Full text |
|---|---|---|---|---|
| Supertonic 3 | Supertone Inc. | BigScience Open RAIL-M | Yes: the four `.onnx` files were reduced to 8-bit weights | `voice/LICENSES.txt` |
| Moonshine Base (English) | Useful Sensors / Moonshine AI, ONNX export by onnx-community | MIT | No | `voice/LICENSES.txt` |
| ONNX Runtime Web 1.31.1 | Microsoft | MIT | No | `voice/LICENSES.txt` |

**The Supertonic licence limits what the model may be used for** (its Attachment A). The limits also apply to you, and to anyone you pass the files to. Speech made with these models is machine-generated.

## Downloaded only when you press Download

| Work | By | Licence |
|---|---|---|
| Pocket TTS | Kyutai, ONNX export by vlapky | CC BY 4.0. Its terms forbid copying a voice without its owner's consent |
| IndicConformer (Hindi) | AI4Bharat, IIT Madras, ONNX export by Rohit252003 | MIT |

## Icons

The icons are drawn by Obsidian from [Lucide](https://lucide.dev) (ISC licence). Sutra contains no icon files.

## Offline books

`tools/offline_books.py` downloads books from their publishers. None is part of this repository or of a release. Their licences are listed in `tools/offline_books.json`.
