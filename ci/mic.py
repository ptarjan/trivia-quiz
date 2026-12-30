"""mic.wav for the fake microphone: 25 s of quiet, then the page's own clip of a name, a few times over."""
import json,io,numpy as np,soundfile as sf
v=json.load(open('next/voice.json')); f,o,l=v['clips']["It's Baltimore."]; a,r=sf.read(io.BytesIO(open('next/big/'+f,'rb').read()[o:o+l]))
q=lambda s: np.random.randn(int(r*s))*.0005
sf.write('mic.wav',np.concatenate([q(25)]+[np.concatenate([a*.7,q(6)]) for _ in range(12)]),r,subtype='PCM_16')
