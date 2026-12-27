# Resonate

Drop in a song and see its chords, in time. A free, open-source take on Chordify.

**Try it: https://kendrick90.github.io/resonate/**

Everything runs in the browser. There is no server, account or upload: your audio stays on your computer. The first song downloads about 115 MB of models, which your browser then keeps.

## Run it

```
npm install
npm run dev
```

The models are stored with [Git LFS](https://git-lfs.com), so install that before cloning.

Then open http://localhost:5180. `npm run build` makes a static site in `dist/` that any web host can serve. Every push to `main` is tested and published to GitHub Pages by `.github/workflows/pages.yml`.
`npm test` runs the unit tests.

## What it does

- **Song:** chords on a bar-by-bar grid, key, tempo and time signature, guitar shapes, slow-down, bar looping, capo, simplified chords, copyable chart.
- **Live guitar:** play a chord into the microphone and see its name, its shape and the notes heard.
- **MIDI keyboard:** plug one in, press "Play a MIDI keyboard" on Chord space or Shapes of music, and play. Chords are named from the exact notes, so nothing is guessed. Works in Chrome, Edge and Firefox; Safari can't read MIDI.

## How it works

| File | Job |
| --- | --- |
| `src/dsp.ts` | Turns sound into the three spectrograms the models expect |
| `src/analysis.ts` | Chords per beat, bars, key, and live chord naming |
| `src/space/`, `space.html` | Chord space: two 3D views that light up with what the models hear. The donut puts chords that share notes side by side; the space of three-note chords (`triads.ts`, `column.ts`) puts chords close when their notes barely move. The guided patterns play in both (`patterns.ts`, `moves.ts`) |
| `src/family/`, `shapes.html` | Shapes of music: 20 known maps of notes, chords and keys, each worked out from its own rule, with sources |
| `src/maths/`, `maths.html` | 14 flat pieces to drag and hear. Six are flat chord maps, each shown under its solid shape on `shapes.html`; the other eight, on `maths.html`, are about instruments, sound and rhythm. One file per piece, on a shared kit (`kit.ts`) and page layout (`place.ts`) |
| `src/steady.ts` | Live mode: settles on one chord per strum and holds it while it rings |
| `src/tuner.ts`, `src/tuner-view.ts` | The guitar tuner |
| `src/record/`, `record.html` | Guided guitar recording; only runs on the dev server |
| `src/worker.ts` | Downloads, caches and runs the models (WebGPU, or CPU if there is none) |
| `src/live.ts` | Microphone |
| `src/midi.ts`, `src/keys-sound.ts` | MIDI keyboards: which keys sound, the chord they make, and a sound for keyboards without one |
| `src/shapes.ts` | Guitar chord shapes |
| `src/main.ts` | The page |

## Known limits

- Songs are described with 14 chord types. 9ths, 11ths, 13ths and slash chords (like D/F#) show as the nearest simpler chord. Live guitar mode also tries slash chords, 9ths, add9, 7sus4 and power chords, less reliably.
- 6/8 and 12/8 songs may show as another time signature, depending on where the beat is felt.
- Measured on recordings that were not used for tuning, counting root and major/minor only: 88.6% of the time right on 82 acoustic guitar clips (GuitarSet), 85.4% on 20 pop songs (RWC Popular; the second chord model probably trained on these, so treat that as flattering), about 80% on voice and piano (Schubert Winterreise, two performances) and 67% on a live jazz band (JazzSAMBA, leaving out drum and bass solos).

## Earlier version

`legacy/` holds the first Resonate (React and FastAPI), kept for reference. It is not part of this app. Still to bring over: the singing pitch display, the karaoke lyrics display, stem splitting and lyric transcription. Its made-up fallback chords, lyrics and melody are not coming over.

## Models

All three are redistributed unchanged under the MIT licence given by their publishers.

- `chordnet.onnx`: ChordNet from [ChordMini](https://github.com/ptnghia-j/ChordMini), exported by [musetric](https://huggingface.co/musetric/chordmini-onnx). Its publisher does not document the training data.
- `chords_lvc.onnx`: [Large-Vocabulary Chord Recognition](https://github.com/music-x-lab/ISMIR2019-Large-Vocabulary-Chord-Recognition), copyright (c) 2023 Music X Lab, exported by [Prisjam](https://huggingface.co/d0d0d9/prisjam-models). Songs use it together with ChordNet; live guitar mode does not yet.
- `beat_this.onnx`: [Beat This!](https://github.com/CPJKU/beat_this), copyright (c) 2024 Institute of Computational Perception, JKU Linz, exported by [Prisjam](https://huggingface.co/d0d0d9/prisjam-models). Its authors note that some training recordings were copyrighted.

`demo.mp3` is synthesised and free to reuse.

## Record your own guitar

Run `npm run dev` and open `/record.html`. It shows a chord, hears you strum, saves the take and moves on. Takes are saved as WAV and JSON files in `recordings/`. Nothing is uploaded, and git ignores the folder. A take with a matching `.replaced.json` was done again, so leave it out of training.
