"""Test voices saying the answers, clean and in road noise: wav/<n>_<voice>_<kind>.wav at 16 kHz, and wav/list.json. SHARD SHARDS."""
import json,sys,os
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
k,n=int(sys.argv[1]),int(sys.argv[2]); names=json.load(open('ci/names.json')); os.makedirs('wav',exist_ok=True)
m=Kokoro('kokoro-v1.0.onnx','voices-v1.0.bin'); V=['am_michael','am_fenrir','am_puck','bm_george']; C=['{}.','Um, {}?','I think {}.','{}, maybe?']
rng=np.random.default_rng(k); out=[]
for i,x in enumerate(names):
    if i%n!=k: continue
    for j,v in enumerate(V[:3]):
        say=x['short'] if j==1 and x.get('short') else x['n']; t=C[(i+j)%4].format(say)
        a,r=m.create(t,voice=v,speed=1.1 if j==2 else 1.0,lang='en-us')
        y=np.interp(np.arange(0,len(a),r/16000),np.arange(len(a)),a).astype(np.float32); y=y/np.abs(y).max()*.35
        y=np.concatenate([np.zeros(12000,np.float32),y,np.zeros(20000,np.float32)])
        for kind,db in (('clean',None),('road',12)):
            z=y.copy()
            if db:
                w=rng.standard_normal(len(z)); f=np.fft.rfft(w); q=np.fft.rfftfreq(len(z),1/16000); f/=np.maximum(q,40)**.8; w=np.fft.irfft(f,len(z)); w/=w.std(); z=z+w*np.sqrt((y[y!=0]**2).mean()/10**(db/10))
            else: z=z+rng.standard_normal(len(z))*.0008
            p=f'wav/{i}_{v}_{kind}.wav'; sf.write(p,z.astype(np.float32),16000,subtype='PCM_16'); out.append({'n':x['n'],'say':t,'f':p,'kind':kind})
json.dump(out,open('wav/list.json','w'))
