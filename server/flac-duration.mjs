export function flacDuration(buffer){
  if(buffer.length<42||buffer.toString('ascii',0,4)!=='fLaC'||(buffer[4]&127)!==0||buffer.readUIntBE(5,3)!==34)return undefined
  const packed=buffer.readBigUInt64BE(18),rate=Number(packed>>44n),samples=Number(packed&0xfffffffffn)
  return rate>0&&samples>0?samples/rate:undefined
}
