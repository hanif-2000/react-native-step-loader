# docs

`states.png` is the image at the top of the main README. It is a screenshot of `states.html`.

To regenerate it after editing `states.html` (macOS, Google Chrome installed):

```sh
cd docs
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1600,1640 --screenshot="$PWD/states.png" "file://$PWD/states.html"
```

`demo.gif` is an animated mockup, not a device recording. Each frame is `demo.html` rendered at a time in milliseconds (`demo.html#<ms>`), then joined with ffmpeg (macOS, Google Chrome and ffmpeg installed):

```sh
cd docs
mkdir -p frames
i=0; for t in $(seq 0 80 11000); do "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --window-size=440,880 --screenshot="$PWD/frames/f$(printf %04d $i).png" "file://$PWD/demo.html#$t"; i=$((i+1)); done
ffmpeg -y -framerate 12.5 -i frames/f%04d.png -vf "tpad=stop_mode=clone:stop_duration=1.2,scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" -loop 0 demo.gif
```

Don't commit `docs/frames/`.
