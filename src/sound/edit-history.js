// Session-local, bounded snapshot history. Audio blobs live separately in IndexedDB.
export class EditHistory {
  constructor(initial, limit=100) {
    this.current=JSON.stringify(initial);
    this.past=[];this.future=[];this.limit=limit;this.group=null;
  }
  get canUndo(){return this.past.length>0;}
  get canRedo(){return this.future.length>0;}
  get undoLabel(){return this.past.at(-1)?.label||"";}
  get redoLabel(){return this.future.at(-1)?.label||"";}
  endGroup(){this.group=null;}
  record(value,{label="sound settings",cue=null,group=null}={}) {
    const next=JSON.stringify(value);
    if(next===this.current){if(group!==this.group)this.endGroup();return false;}
    if(!group||group!==this.group||!this.past.length){
      this.past.push({snapshot:this.current,label,cue});
      if(this.past.length>this.limit)this.past.shift();
    }
    this.current=next;this.future.length=0;this.group=group;
    return true;
  }
  move(from,to){
    this.endGroup();
    const entry=from.pop();if(!entry)return null;
    to.push({...entry,snapshot:this.current});
    this.current=entry.snapshot;
    return {config:JSON.parse(this.current),label:entry.label,cue:entry.cue};
  }
  undo(){return this.move(this.past,this.future);}
  redo(){return this.move(this.future,this.past);}
}
