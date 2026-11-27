export function wavDuration(buffer) {
  if(buffer.length<12||buffer.toString('ascii',0,4)!=='RIFF'||buffer.toString('ascii',8,12)!=='WAVE')return undefined
  let bytesPerSecond=0,dataSize=0
  for(let at=12;at+8<=buffer.length;){
    const type=buffer.toString('ascii',at,at+4),size=buffer.readUInt32LE(at+4),start=at+8
    if(start+size>buffer.length)return undefined
    if(type==='fmt '&&size>=16){const format=buffer.readUInt16LE(start);if(![1,3,65534].includes(format))return undefined;bytesPerSecond=buffer.readUInt32LE(start+8)}
    if(type==='data')dataSize+=size
    at=start+size+(size%2)
  }
  return bytesPerSecond&&dataSize?dataSize/bytesPerSecond:undefined
}
