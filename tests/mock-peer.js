// Faux PeerJS (BroadcastChannel) pour tester sans serveur de signalisation.
(() => {
  const bc = () => new BroadcastChannel('mockpeer');
  class Conn { constructor(peer, remote, id){ this.peer=peer; this.peerId=remote; this.connectionId=id; this.open=false; this.h={}; }
    on(e,f){ (this.h[e]=this.h[e]||[]).push(f); } emit(e,a){ (this.h[e]||[]).forEach(f=>f(a)); }
    send(d){ this.peer.ch.postMessage({type:'data', to:this.peerId, from:this.peer.id, cid:this.connectionId, d:JSON.parse(JSON.stringify(d))}); }
    close(){ if(!this.open) return; this.open=false; this.peer.ch.postMessage({type:'close', to:this.peerId, from:this.peer.id, cid:this.connectionId}); this.emit('close'); } }
  class Peer { constructor(id){ if(typeof id!=='string') id='p'+Math.random().toString(36).slice(2); this.id=id; this.h={}; this.conns={}; this.ch=bc();
      this.ch.onmessage=({data:m})=>{ if(m.to!==this.id) return;
        if(m.type==='connect'){ const c=new Conn(this,m.from,m.cid); this.conns[m.cid]=c; this.emit('connection',c); c.open=true; c.emit('open'); this.ch.postMessage({type:'ack',to:m.from,from:this.id,cid:m.cid}); }
        else if(m.type==='ack'){ const c=this.conns[m.cid]; c.open=true; c.emit('open'); }
        else if(m.type==='data'){ this.conns[m.cid]?.emit('data', m.d); }
        else if(m.type==='close'){ const c=this.conns[m.cid]; if(c&&c.open){ c.open=false; c.emit('close'); } } };
      setTimeout(()=>this.emit('open',this.id),20); }
    on(e,f){ (this.h[e]=this.h[e]||[]).push(f); } emit(e,a){ (this.h[e]||[]).forEach(f=>f(a)); }
    connect(remote){ const cid='c'+Math.random().toString(36).slice(2); const c=new Conn(this,remote,cid); this.conns[cid]=c; this.ch.postMessage({type:'connect',to:remote,from:this.id,cid}); return c; }
    reconnect(){} destroy(){ Object.values(this.conns).forEach(c=>c.close()); this.ch.close(); } }
  Object.defineProperty(window,'Peer',{value:Peer,writable:false}); Object.defineProperty(window,'peerjs',{value:{Peer},writable:false});
})();
