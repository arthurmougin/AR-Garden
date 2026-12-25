import struct, json, pathlib
for file in [r"C:\Users\Arthur Mougin\Projects\AR-Garden\public\assets\models\door\door-from-gravity-sketch.glb",r"C:\Users\Arthur Mougin\Projects\AR-Garden\public\assets\models\garden\garden-no-sky-gpu-instanced.glb"]:
  with open(file,"rb") as f:
    f.read(12); size,typ=struct.unpack("<II",f.read(8)); d=json.loads(f.read(size))
  print("\n",pathlib.Path(file).name)
  print("scenes",d.get("scenes"))
  for i,node in enumerate(d.get("nodes",[])[:80]):print(i,node.get("name"),"mesh",node.get("mesh"),"xyz",node.get("translation"),"scale",node.get("scale"))
