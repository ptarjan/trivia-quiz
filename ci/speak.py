"""Speaks every line of lines.json with Kokoro: speak.py SHARD SHARDS, one mp3 each in out/."""
import json,sys,hashlib,subprocess,os,re
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
from misaki import en, espeak
k,n=int(sys.argv[1]),int(sys.argv[2]); L=json.load(open('ci/lines.json')); os.makedirs('out',exist_ok=True)
m=Kokoro('kokoro-v1.0.onnx','voices-v1.0.bin'); g=en.G2P(trf=False,british=False,fallback=espeak.EspeakFallback(british=False))
SAY=json.load(open('ci/say.json')) if os.path.exists('ci/say.json') else {}
for i,t in enumerate(L):
    if i%n!=k: continue
    h=hashlib.sha1(t.encode()).hexdigest()[:12]; s=t
    for a,b in SAY.items(): s=s.replace(a,b)
    parts=[]
    for x in re.split(r"(?<=[.!?:]) +(?=[A-Z'])",s):
        ph,_=g(x)
        if not ph.strip(): continue
        a,r=m.create(ph,voice='af_heart',speed=1.0,is_phonemes=True); parts+=[a,np.zeros(int(r*.22),dtype=np.float32)]
    sf.write('t.wav',np.concatenate(parts[:-1]),r)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i','t.wav','-af','loudnorm=I=-16:TP=-1.5','-ar','24000','-ac','1','-c:a','libmp3lame','-b:a','32k','-map_metadata','-1','-write_xing','0',f'out/{h}.mp3'],check=True)
