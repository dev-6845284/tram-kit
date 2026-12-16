#!/usr/bin/env bash
# Rebuilds docs/media from the synthetic fixture. Needs: a tram-kit checkout (TRAM, with
# `npm --prefix build ci` done), ffmpeg, Python 3 with Pillow, playwright-core (PLAYWRIGHT_DIR =
# the folder holding its package.json) and a Chromium (CHROME = its executable).
# Usage: TRAM=../tram-kit PLAYWRIGHT_DIR=… CHROME=… capture/make.sh <work dir>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); W=${1:?work dir}; mkdir -p "$W"; cd "$W"
node "$TRAM/tools/make-fixture.mjs" >/dev/null   # writes $TRAM/test/fixtures/graph.json (deterministic)
node "$here/retitle.mjs" "$TRAM/test/fixtures/graph.json" demo.json vault
node "$TRAM/tools/serve-harness.mjs" --data demo.json --vault vault --port 8731 & srv=$!
trap 'kill $srv' EXIT; sleep 1
U=http://127.0.0.1:8731/panel/tram/index.html
R="node $here/record.mjs"
SEL="(async()=>{const k=window.__tram.state.nodes.find(n=>n.title.startsWith('A11Y PASS')).key;document.querySelector('[data-key=\"'+k+'\"]').click();await new Promise(r=>setTimeout(r,1500));document.getElementById('fit-btn').click()})()"
LAY="localStorage.setItem('tram:layout.split', JSON.stringify({top:0.2, tree:0.5}))"
ZOOM="(()=>{const c=window.__tram.view.sigma.getCamera();c.setState({ratio:c.getState().ratio*0.72})})()"
$R pw "$U?theme=dark" "$here/story.js"
$R s-dark "$U?theme=dark" "" dark "$SEL"
$R s-text "$U?theme=dark&textSize=150" "" dark "$SEL"
PRE="localStorage.setItem('tram:themes', JSON.stringify({current:'cvd',list:[]}))" $R s-cvd "$U?theme=dark" "" dark "document.getElementById('graph-legend-btn').click()"
PRE="$LAY" $R g-light "$U?theme=light" "" light "$ZOOM"
PRE="$LAY" $R g-lighthc "$U?theme=light&contrast=on" "" light "$ZOOM"
(cd pw && ffmpeg -v error -y -f concat -safe 0 -i list.txt -vf "fps=10,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" ../hero.gif)
mkdir -p media && python3 -I "$here/build_media.py" && cp hero.gif media/
echo "media in $W/media: look at every image before copying it to docs/media"
