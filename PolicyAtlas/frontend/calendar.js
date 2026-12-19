// Heap key: time, event priority, insertion sequence. Releases precede requests.
function earlier(a,b){return a.t<b.t||(a.t===b.t&&(a.k<b.k||(a.k===b.k&&a.seq<b.seq)));}
export class Calendar{
  constructor(){this.heap=[];this.seq=0;}
  add(t,k,a,pool=null){
    const e={t,k,a,pool,seq:this.seq++},h=this.heap;
    let i=h.length;h.push(e);
    while(i){const j=(i-1)>>1;if(!earlier(e,h[j]))break;h[i]=h[j];i=j;}h[i]=e;
  }
  pop(){
    const h=this.heap,first=h[0],tail=h.pop();
    if(h.length){let i=0;while(2*i+1<h.length){
      let j=2*i+1;if(j+1<h.length&&earlier(h[j+1],h[j]))j++;
      if(!earlier(h[j],tail))break;h[i]=h[j];i=j;
    }h[i]=tail;}return first;
  }
}
