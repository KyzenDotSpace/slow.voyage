import json,sys
r=json.load(open(sys.argv[1]))[0]['result']
b=[x['bufferData']+x['bufferSubData']+x['texImage2D']+x['texSubImage2D'] for x in r['frames']]
print('over 1MB',sum(v>1e6 for v in b[300:]),'over .9',sum(v>9e5 for v in b[300:]))
for i in sorted(range(300,len(b)),key=lambda i:-b[i])[:int(sys.argv[2])]:
  print(i,b[i])
  for u in r['large']:
    if u['frame']==i: print('    ',u['bytes'],u['size'],u['owner'][-80:])
