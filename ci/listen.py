"""Hears the finished clips back: names whose clip a recogniser cannot recognise."""
import json,difflib,re,io,sys
from faster_whisper import WhisperModel
import soundfile as sf, numpy as np
v=json.load(open('next/voice.json')); m=WhisperModel('small.en',compute_type='int8'); k,n=int(sys.argv[1]),int(sys.argv[2])
c=lambda s: re.sub('[^a-z0-9]','',s.lower()); D=v['deck']; names=[i['n'] for i in D['pool']]+[i['n'] for l in D['lessons'] for i in l['items']]
T=[f"Right, {x}." for x in names]+[t for t in v['clips'] if 'pal-yah' in t or 'Llareggub' in t or 'Pagliacci' in t]
def hear(b):
    a,r=sf.read(io.BytesIO(b),dtype='float32'); return np.interp(np.arange(0,len(a),r/16000),np.arange(len(a)),a).astype('float32')
for i,t in enumerate(T):
    if i%n!=k: continue
    f,o,l=v['clips'][t]; b=open('next/big/'+f,'rb').read()[o:o+l]; s=' '.join(x.text for x in m.transcribe(hear(b),beam_size=3)[0]).strip()
    r=difflib.SequenceMatcher(None,c(t),c(s)).ratio()
    if r<.8 or 'pal-yah' in t or 'Llareggub' in t: print(f'{r:.2f} | {t} | {s}',flush=True)
