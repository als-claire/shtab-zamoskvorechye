// Geographic coordinates and OSM tiles share the same Web Mercator projection.
function makeDistrictMap(container, homes, onSelect) {
  const tileSize = 256;
  const project = (lat, lng) => {
    const r = lat * Math.PI / 180;
    return [(lng + 180) / 360, (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2];
  };
  const located = homes.filter(h => h.lat != null && h.lng != null);
  const points = located.map(h => project(h.lat, h.lng));
  const bounds = [0, 1].map(i => {
    const values = points.map(p => p[i]);
    return [Math.min(...values), Math.max(...values)];
  });
  let center, zoom, displayed = located;
  function fit() {
    center = points.length ? bounds.map(([a,b]) => (a+b)/2) : project(55.734,37.635);
    zoom = points.length ? Math.min(17,...bounds.map(([a,b],i) =>
      Math.floor(Math.log2(Math.max(160,(i ? container.clientHeight : container.clientWidth)-64) /
        (tileSize*Math.max(0.000001,b-a)))))) : 15;
    zoom = Math.max(10,zoom);
  }
  const layer = document.createElement('div'), marks = document.createElement('div');
  layer.className='base-tiles'; marks.className='house-marks';
  const controls=document.createElement('div'); controls.className='geo-controls';
  const tiles = new Map();
  function redraw() {
    const scale=tileSize*2**zoom;
    const left=center[0]*scale-container.clientWidth/2, top=center[1]*scale-container.clientHeight/2;
    const visible=new Set();
    for(let x=Math.floor(left/tileSize); x<=Math.floor((left+container.clientWidth)/tileSize); x++){
      for(let y=Math.floor(top/tileSize); y<=Math.floor((top+container.clientHeight)/tileSize); y++){
        const key=zoom+'/'+x+'/'+y; visible.add(key);
        let tile=tiles.get(key);
        if(!tile){
          tile=document.createElement('img'); tile.alt='';tile.draggable=false;
          tile.onload=()=>{tile.style.visibility='visible';};
          tile.style.visibility='hidden';
          tile.src='https://tile.openstreetmap.org/'+key+'.png';
          tiles.set(key,tile); layer.append(tile);
        }
        tile.style.left=(x*tileSize-left)+'px'; tile.style.top=(y*tileSize-top)+'px';
      }
    }
    for(const [key,tile] of tiles) if(!visible.has(key)){tile.remove();tiles.delete(key);}
    marks.replaceChildren();
    for(const h of displayed){
      if(h.lat==null || h.lng==null) continue;
      const [x,y]=project(h.lat,h.lng);
      const pin=document.createElement('button');
      pin.type='button';pin.className='geo-pin'+(h.visited?' done':'');
      pin.textContent=h.visited?'✓':h.address.split(/дом\s+/i).pop().split(',')[0];
      pin.title=h.address;pin.setAttribute('aria-label',h.address);
      pin.style.left=(x*scale-left)+'px';pin.style.top=(y*scale-top)+'px';
      pin.onclick=()=>onSelect(h);marks.append(pin);
    }
  }
  for(const [label,title,action] of [
    ['+','Увеличить',()=>{zoom=Math.min(19,zoom+1);}],
    ['−','Уменьшить',()=>{zoom=Math.max(10,zoom-1);}],
    ['Весь округ','Показать весь округ',fit]
  ]){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;
    b.setAttribute('aria-label',title);b.onclick=()=>{action();redraw();};controls.append(b);
  }
  const credit=document.createElement('a');credit.className='geo-credit';credit.href='https://www.openstreetmap.org/copyright';
  credit.textContent='© OpenStreetMap';credit.target='_blank';credit.rel='noopener';
  container.replaceChildren(layer,marks,controls,credit);
  let drag;
  container.onpointerdown=e=>{
    if(e.target.closest('button,a'))return;
    drag=[e.clientX,e.clientY,...center];container.setPointerCapture(e.pointerId);
  };
  container.onpointermove=e=>{
    if(!drag)return;
    const scale=tileSize*2**zoom;
    center=[drag[2]-(e.clientX-drag[0])/scale,drag[3]-(e.clientY-drag[1])/scale];redraw();
  };
  container.onlostpointercapture=()=>{drag=null;};
  fit();redraw();
  new ResizeObserver(()=>{if(container.clientWidth)redraw();}).observe(container);
  return {invalidateSize:redraw,panTo:([lat,lng])=>{center=project(lat,lng);redraw();},
    setHouses:rows=>{displayed=rows;redraw();}};
}
