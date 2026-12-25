# Poof: webcam exit effects

A Chrome and Edge extension that lets you teleport, dissolve or blast off out of a video call.

![All 13 exits and 4 looks, shown on a test character](effects-preview.jpg)

- **A real vanish:** Poof finds you in the picture, learns the room behind you, and fills in the part it never saw. No green screen and no photo needed.
- **Hand signs:** hold up a peace sign for a second to vanish, and again to come back. Six signs to choose from.
- **13 exits:** Teleport, Dust, Portal, Glitch, Beam, Black Hole, Smoke, 8-Bit, TV Off, Bad Connection, Diwali Rocket, Marigold Petals, Rub Me Out
- **4 looks while you're visible:** Power Up, Ghost, Shadow Clones, Pencil Sketch
- **Extras:** come back in reverse, random effect, timer, auto-leave, clip recording, practice studio

## Install (about 1 minute)

1. Download `poof-extension.zip` from [Releases](https://github.com/kaz004/poof/releases/latest) and unzip it to a folder you will keep.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the unzipped folder.
5. The practice studio opens. Click **Turn on camera**.

## Use it

1. Turn on your camera and sit normally. Poof learns your room in about 10 to 20 seconds, then draws the part behind you (up to a minute).
2. For a perfect background, step out of view for 3 seconds once.
3. Choose an effect, then hold your hand sign, press **Vanish**, or use Alt + Shift + V.
4. Do the same to come back.

If you vanish while Poof is still drawing the part behind you, it finishes first and then vanishes by itself. Press **Vanish now** to go at once.

In a call, the Poof panel appears when your camera turns on. If the call was open before you installed Poof, reload the tab.

## Where it works

The browser versions of Google Meet, Zoom, Teams, Jitsi and Discord. It has been tested in Chrome with a mock meeting; if something breaks in a real call, please open an issue.

### Discord and other desktop apps

Desktop apps can't load extensions. Either use [discord.com/app](https://discord.com/app) in Chrome, or send the studio to the app with [OBS Studio](https://obsproject.com):

1. Open the Poof studio, turn off **Mirror my view** and press **Full screen**.
2. In OBS, add a **Window Capture** (or **Display Capture**) of it and press **Start Virtual Camera**.
3. In Discord, open **Settings > Voice & Video** and choose **OBS Virtual Camera**.
4. Keep the studio visible on screen, click it, and press Alt + Shift + V to vanish.

## Good to know

- Your mic stays on while you are hidden.
- Only you hear the sounds.
- Keep the camera still. If it moves, Poof learns the room again.
- A chair that sticks out beside you vanishes with you. If you stepped out of view once, others see the whole empty chair instead.
- Whatever is always hidden behind you is a guess. Plain walls look natural; shelves and pictures can look slightly wrong unless you step out once.
- The models need about 130 MB of disk space. Drawing the hidden part uses the processor for under a minute, then stops.
- If the models can't start on a computer, Poof asks for a photo of the empty room instead.
- Video is processed on your computer and nothing is uploaded by Poof. What it learns about your room is forgotten when the tab closes. If you use the photo option, that photo stays in the browser until you delete it.

## Tests

`test/` holds the browser tests: `make_cam.py` builds a fake webcam video, `meet.mjs` runs a mock meeting, `extra.mjs` covers the studio and auto-leave. `smart.mjs` checks room learning and hand signs, and needs a video of a real person giving a thumbs up (`CAM=path/to/video.mjpeg`). `extra.mjs ai` and `meet.mjs` need a real person who starts out of view. To test the photo route, delete the files in `ai/models` in a copy of the extension and set `EXT` to it and `NO_AI=1`. `finish.mjs` checks that an early exit waits for the drawing (it needs a real person who is always in view). `fill.mjs` times the fill.

To run them (Windows, needs Node, Python with Pillow and NumPy, ffmpeg, openssl and Chrome), from `test/`:

    python make_cam.py
    openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj "/CN=meet.google.com"
    node meet.mjs
    node extra.mjs studio
    node extra.mjs leave
    node extra.mjs inphoto

Run `meet.mjs` on its own: it is timing-sensitive.

## Models used

[MediaPipe](https://github.com/google-ai-edge/mediapipe) finds the person and reads hand signs, [LaMa](https://github.com/advimman/lama) fills the room, and [ONNX Runtime](https://github.com/microsoft/onnxruntime) runs it. All run on your computer. Licences are in `extension/ai/LICENSES.txt`.

## Author

Made by [Kavyansh Singh](https://github.com/kaz004). Released under the [MIT License](LICENSE).
