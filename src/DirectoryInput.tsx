import {useState} from 'react'
export default function DirectoryInput({label,value,onChange,disabled=false}:{label:string;value:string;onChange:(value:string)=>void;disabled?:boolean}){
 const [error,setError]=useState(''),[picking,setPicking]=useState(false)
 async function choose(){setPicking(true);setError('');try{const selected=await window.api!.chooseDirectory!(value);if(selected)onChange(selected)}catch(e){setError((e as Error).message)}finally{setPicking(false)}}
 return <label>{label}<div className="directory-input"><input aria-label={label} value={value} disabled={disabled||picking} onChange={e=>{setError('');onChange(e.target.value)}}/>{window.api?.chooseDirectory&&<button type="button" className="button" aria-label={'浏览'+label} disabled={disabled||picking} onClick={choose}>浏览文件夹</button>}</div>{!window.api?.chooseDirectory&&<small>浏览器预览请填写完整路径，例如 D:\AI；桌面版可浏览选择文件夹。</small>}{error&&<small role="alert">{error}</small>}</label>
}
