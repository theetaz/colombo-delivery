import React,{useEffect,useRef,useState} from 'react';
import {createRideWorld} from './runtime.js';

function Minimap({route,position}){
  if(!route)return null;
  const b=route.bounds,pad=30,width=b.maxX-b.minX+pad*2,height=b.maxZ-b.minZ+pad*2;
  return <svg className="ride-map" viewBox={`${b.minX-pad} ${b.minZ-pad} ${width} ${height}`} role="img" aria-label="North-up map of the selected corridor and courier position">
    <rect x={b.minX-pad} y={b.minZ-pad} width={width} height={height} fill="#edf0dc"/>
    {route.corridor.roads.map(road=><polyline key={road.id} points={road.centerline.map(p=>`${p[0]},${p[2]}`).join(' ')} fill="none" stroke="#697568" strokeWidth="8"/>)}
    <circle cx="0" cy="0" r="13" fill="#ae5e87"/><text x="20" y="12" fontSize="39" fill="#454e41">Tower</text>
    {position&&<g transform={`translate(${position.x} ${position.z})`}><circle r="22" fill="#db633c" stroke="#fff" strokeWidth="7"/><path d="M 0 -38 L -13 -12 L 13 -12 Z" fill="#db633c" transform={`rotate(${-position.yaw*180/Math.PI})`}/></g>}
    <text x={b.minX+8} y={b.minZ+55} fontSize="46" fill="#354738">N ↑</text>
  </svg>;
}
export default function Ride(){
  const host=useRef(null),runtime=useRef(null);
  const [route,setRoute]=useState(null),[error,setError]=useState(''),[state,setState]=useState({speed:0,label:'On foot',hint:'Loading the route…',surface:'pavement'});
  useEffect(()=>{
    let alive=true,instance;
    createRideWorld(host.current,{onReady:value=>alive&&setRoute(value),onState:value=>alive&&setState(value)})
      .then(value=>{if(!alive)return value.dispose();instance=value;runtime.current=value;window.__COLOMBO_RIDE__=value;})
      .catch(reason=>alive&&setError(reason.message));
    return ()=>{alive=false;instance?.dispose();runtime.current=null;if(window.__COLOMBO_RIDE__===instance)delete window.__COLOMBO_RIDE__;};
  },[]);
  return <main className="ride-shell">
    <div ref={host} className="ride-canvas"/>
    <header className="ride-header"><span>Colombo Ride · geometry review</span><h1>Along Beira Lake</h1><p>3.94 km of mapped roads · no traffic</p></header>
    <aside className="ride-panel">
      {error?<p role="alert">Could not load the ride: {error}</p>:<>
        <div className="ride-speed"><strong>{state.speed.toFixed(1)}</strong><span>km/h</span></div>
        <h2>{state.road||'Gamini Hall'}</h2><p>{state.label} · {state.surface}{state.paused?' · Paused':''}</p>
        <p className="ride-hint" aria-live="polite">{state.hint}</p>
        <button disabled={!route||!state.canInteract} onClick={()=>runtime.current?.interact()}>E · {state.mode==='ride'?'Dismount':'Mount bicycle'}</button>
        <div className="ride-actions"><button disabled={!route} onClick={()=>runtime.current?.pause(!state.paused)}>{state.paused?'Resume':'Pause'}</button><button disabled={!route} onClick={()=>state.inspection?runtime.current?.follow():runtime.current?.overview()}>{state.inspection?'Follow':'Overview'}</button></div>
        <Minimap route={route} position={state.position}/>
        <p className="ride-controls">WASD / arrows · move<br/>Shift · sprint while riding<br/>S / ↓ · brake · E · mount / dismount<br/>Space · pause</p>
        {route&&<small>{state.drawCalls??0} draw calls · {(state.triangles??0).toLocaleString()} triangles<br/>{state.look}</small>}
      </>}
    </aside>
    <footer>Prototype widths and bridge decks · human riding review pending. <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · regional terrain: Mapzen.</footer>
  </main>;
}
