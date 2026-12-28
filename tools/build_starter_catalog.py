#!/usr/bin/env python3
"""CC0 motion-only VRMA conversion. Usage: python tools/build_starter_catalog.py UAL2.glb <folder of rerofumi VRMA> <folder of CC0 converter idle.vrma/dance.vrma>"""
import hashlib,json,math,struct,sys
from pathlib import Path
DEST=Path(__file__).resolve().parent.parent/'assets'/'starter'
M={'pelvis':'hips','spine_01':'spine','spine_02':'chest','spine_03':'upperChest','neck_01':'neck','Head':'head'}
for suffix,side in [('l','left'),('r','right')]:
 for orig,target in [('clavicle','Shoulder'),('upperarm','UpperArm'),('lowerarm','LowerArm'),('hand','Hand'),('thigh','UpperLeg'),('calf','LowerLeg'),('foot','Foot'),('ball','Toes')]:M[f'{orig}_{suffix}']=side+target
 for orig,target in [('index','Index'),('middle','Middle'),('ring','Ring'),('pinky','Little')]:
  for i,j in enumerate(['Proximal','Intermediate','Distal'],1):M[f'{orig}_{i:02}_{suffix}']=side+target+j
 for i,j in enumerate(['Metacarpal','Proximal','Distal'],1):M[f'thumb_{i:02}_{suffix}']=side+'Thumb'+j
# Only prop-free motions reviewed on sampled skeleton poses. Keep old IDs
# stable: retired starter files already imported belong to the user's library.
SPECS=[
 ('pose','fold_arms','Idle_FoldArms_Loop','Скрестить руки','Fold arms',['think'],''),
 ('emotion','no','Idle_No_Loop','Отрицание','Disagree',[],''),
 ('emotion','yes','Yes','Согласие (жест рукой)','Agree (hand gesture)',[],''),
 ('motion','walk','Walk_Loop','Ходьба на месте','Walk in place',[],'')]
NATIVE=[('emotion','hello','fm_hello.vrma','Приветствие','Greeting',['call'],''),
 ('emotion','cheer','fm_cheer.vrma','Подбодрить','Cheer up',['yay'],'')]
CONVERTED=[
 ('pose','neutral_idle','idle.vrma','Спокойное ожидание','Neutral idle',[],''),
 ('dance','short_dance','dance.vrma','Короткий танцевальный цикл','Short dance loop',[],'')]
CONVERTED_SHA={'idle.vrma':'6a5c20c0ab927a7f87c923b82113fb677cf9315f5b0cbe3d1de4586ae4a0a925','dance.vrma':'b8d6a637bb842166a3c604315bfc3a69baf074f76be51013f0d072c8b9ab2e79'}
def read_glb(p):
 b=p.read_bytes();magic,version,length=struct.unpack_from('<III',b);assert magic==0x46546c67 and version==2 and length==len(b)
 n,typ=struct.unpack_from('<II',b,12);assert typ==0x4e4f534a
 j=json.loads(b[20:20+n]);m,typ=struct.unpack_from('<II',b,20+n);assert typ==0x004e4942
 return j,b[28+n:28+n+m]
def accessor(j,b,i):
 a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];n={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];assert a['componentType']==5126 and not a.get('sparse')
 start=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',4*n)
 return [list(struct.unpack_from('<'+'f'*n,b,start+k*stride)) for k in range(a['count'])]
def mul(a,b):
 ax,ay,az,aw=a;bx,by,bz,bw=b
 return [aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz]
def norm(a):
 n=math.sqrt(sum(x*x for x in a));assert n>0 and math.isfinite(n)
 return [x/n for x in a]
def inv(a):return [-a[0],-a[1],-a[2],a[3]]
def rotate(q,v):return mul(mul(q,[*v,0]),inv(q))[:3]
def add(a,b):return [x+y for x,y in zip(a,b)]
def sub(a,b):return [x-y for x,y in zip(a,b)]
def glb(j,b):
 j['buffers']=[{'byteLength':len(b)}];s=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();s+=b' '*((-len(s))%4);b+=b'\x00'*((-len(b))%4)
 return struct.pack('<IIIII',0x46546c67,2,12+8+len(s)+8+len(b),len(s),0x4e4f534a)+s+struct.pack('<II',len(b),0x004e4942)+b
def convert(src,name):
 j,b=src;nodes=j['nodes'];parents={c:i for i,n in enumerate(nodes) for c in n.get('children',[])}
 idx={i:M[n['name']] for i,n in enumerate(nodes) if n.get('name') in M};assert len(idx)==52
 wr={}
 def world(i):
  if i in wr:return wr[i]
  n=nodes[i];q=norm(n.get('rotation',[0,0,0,1]));p=n.get('translation',[0,0,0])
  if i in parents:
   pq,pp=world(parents[i]);q=norm(mul(pq,q));p=add(pp,rotate(pq,p))
  wr[i]=q,p;return q,p
 out={'asset':{'version':'2.0','generator':'Anim Studio Quaternius CC0 normalization'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'accessors':[],'bufferViews':[],'extensionsUsed':['VRMC_vrm_animation']}
 ix={i:k for k,i in enumerate(idx)};human={h:{'node':ix[i]} for i,h in idx.items()};out['extensions']={'VRMC_vrm_animation':{'specVersion':'1.0','humanoid':{'humanBones':human}}}
 for i,h in idx.items():
  _,p=world(i);parent=parents.get(i)
  while parent is not None and parent not in idx:parent=parents.get(parent)
  out['nodes'].append({'name':h,'translation':sub(p,world(parent)[1]) if parent is not None else p})
  if parent is None:out['scenes'][0]['nodes'].append(ix[i])
 for i,h in idx.items():
  parent=parents.get(i)
  while parent is not None and parent not in idx:parent=parents.get(parent)
  if parent is not None:out['nodes'][ix[parent]].setdefault('children',[]).append(ix[i])
 assert len(out['scenes'][0]['nodes'])==1 and out['nodes'][human['hips']['node']]['translation'][1]>.5
 a=next(a for a in j['animations'] if a['name']==name);channels=[];samplers=[];binout=bytearray();cache={}
 def acc(vals,kind):
  key=(kind,tuple(tuple(x) for x in vals))
  if key in cache:return cache[key]
  offset=len(binout);flat=[x for row in vals for x in row];assert all(math.isfinite(x) for x in flat)
  binout.extend(struct.pack('<'+'f'*len(flat),*flat));view=len(out['bufferViews']);out['bufferViews'].append({'buffer':0,'byteOffset':offset,'byteLength':len(flat)*4})
  d={'bufferView':view,'componentType':5126,'count':len(vals),'type':kind}
  if kind=='SCALAR':d.update(min=[min(flat)],max=[max(flat)])
  n=len(out['accessors']);out['accessors'].append(d);cache[key]=n;return n
 for ch in a['channels']:
  i=ch['target']['node'];kind=ch['target']['path']
  if i not in idx or kind not in ['rotation','translation'] or (kind=='translation' and idx[i]!='hips'):continue
  s=a['samplers'][ch['sampler']];assert s.get('interpolation','LINEAR')=='LINEAR'
  times=accessor(j,b,s['input']);vals=accessor(j,b,s['output']);assert len(times)==len(vals) and len(times)>=2 and all(times[k]>times[k-1] for k in range(1,len(times)))
  if kind=='rotation':
   pq=world(parents[i])[0] if i in parents else [0,0,0,1];iq=inv(world(i)[0]);vals=[norm(mul(mul(pq,q),iq)) for q in vals]
   for k in range(1,len(vals)):
    if sum(x*y for x,y in zip(vals[k-1],vals[k]))<0:vals[k]=[-x for x in vals[k]]
  else:
   pq,pp=world(parents[i]);vals=[add(pp,rotate(pq,v)) for v in vals]
   for v in vals:v[0],v[2]=vals[0][0],vals[0][2]
  if all(max(abs(x-y) for x,y in zip(v,vals[0]))<1e-6 for v in vals[1:]):times=[times[0],times[-1]];vals=[vals[0],vals[-1]]
  n=len(samplers);samplers.append({'input':acc(times,'SCALAR'),'output':acc(vals,'VEC4' if kind=='rotation' else 'VEC3'),'interpolation':'LINEAR'});channels.append({'sampler':n,'target':{'node':ix[i],'path':kind}})
 out['animations']=[{'name':name,'samplers':samplers,'channels':channels}];assert len(channels)>=52
 return glb(out,bytes(binout))
def entry(spec,source,filename,data):
 cat,id,orig,ru,en,activity,note=spec;j,b=read_glb(filename);a=j['animations'][0];duration=max(accessor(j,b,s['input'])[-1][0] for s in a['samplers'])
 return dict(id=id,category=cat,ru=ru,en=en,source=source,original=orig,duration=round(duration,2),activity=activity,note=note,sha256=hashlib.sha256(data).hexdigest())
def main():
 DEST.mkdir(exist_ok=True,parents=True);ual2=read_glb(Path(sys.argv[1]));native=Path(sys.argv[2]);entries=[]
 for spec in SPECS:
  source='ual1' if spec[1]=='walk' else 'ual2';data=convert(read_glb(DEST.parent/'walk_ual.glb') if source=='ual1' else ual2,spec[2]);f=DEST/(spec[1]+'.vrma');f.write_bytes(data);entries.append(entry(spec,source,f,data))
 for spec in NATIVE:
  f=DEST/(spec[1]+'.vrma');data=(native/spec[2]).read_bytes();f.write_bytes(data);entries.append(entry(spec,'rerofumi',f,data))
 converted=Path(sys.argv[3])
 for spec in CONVERTED:
  data=(converted/spec[2]).read_bytes()
  assert hashlib.sha256(data).hexdigest()==CONVERTED_SHA[spec[2]], "Converter asset changed: re-review before bundling"
  f=DEST/(spec[1]+'.vrma');f.write_bytes(data);entries.append(entry(spec,'retarget',f,data))
 # Prune bundled files only; never touch the runtime/user library.
 keep={e['id']+'.vrma' for e in entries}
 for old in DEST.glob('*.vrma'):
  if old.name not in keep: old.unlink()
 (DEST/'catalog.json').write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n');print(len(entries),'clips;',sum(p.stat().st_size for p in DEST.glob('*.vrma')),'bytes')
if __name__=='__main__':main()
