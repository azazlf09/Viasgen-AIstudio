import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,Copy,HelpCircle,X} from 'lucide-react'
import './tutorial.css'
import {request} from './types'

export const tutorialSeenKey='studio-tutorial-seen'
const chapters=[
  {name:'快速开始',title:'首次使用与环境检测',intro:'已自动检测本机依赖。需要本地生成时，先选择后台和模型的存放位置；只用 API 可以跳过安装。',steps:[
    ['建一个项目','点击左侧“新建项目”，为这次创作取个名字。图片、声音和生成记录会放在一起。'],
    ['选择模式和模型','在底部创作栏选择图片或音频，再选一个可用模型。没有模型时，先看下一章“连接模型”。'],
    ['描述想法，点击生成','先用默认参数试一次。结果会出现在当前项目；点击“重新编辑”可以恢复上次参数继续调整。']
  ],tip:'教程只介绍操作，不会替你提交生成。使用云端 API 或即梦 CLI 时，费用或积分由对应服务收取。'},
  {name:'连接模型',title:'先接好一种服务就够了',intro:'打开“设置与连接”，按手头已有的服务选择下面一种方式。已经有可选模型时，可以直接跳到下一章。',steps:[
    ['使用模型 API','在“模型 API”添加服务，选择匹配的协议，填写服务商提供的地址、API Key 和模型 ID，启用并保存设置。可以先测试连接。'],
    ['使用本地图片或音乐','先在“依赖与安装”检测并按需安装 ComfyUI 和模型，再到“后台引擎”开启，到“本地工作流”导入 API 格式工作流。普通画布 JSON 不能直接导入这里。'],
    ['使用本地配音','在“依赖与安装”安装 VoiceStudio，再开启语音后台并按需下载模型。到“本地音频”检测模型与音色并保存。']
  ],tip:'本地 Agent 和 CLI 属于可选工具，不是使用 API 或 ComfyUI 生图的前提。后台可按需开启，也可勾选随Viasgen-AI Studio启动。'},
  {name:'图片与视频',title:'先出图，再逐步加参考',intro:'瀑布流适合快速尝试。每次只改一两个条件，更容易看出效果差异。',steps:[
    ['描述画面','选择图片生成与模型，描述主体、环境、光线和构图，再选比例与数量。支持自定义尺寸的模型会显示宽高输入。'],
    ['按需加入参考','用创作栏的添加参考入口上传图片。当前 H3 工作流最多支持 4 张参考，第一张默认是主要编辑对象；可以调整顺序。其他接口以界面显示的能力为准。'],
    ['查看与继续修改','点击瀑布流图片，或双击画布图片看大图；用“重新编辑”恢复参数。本地 LoRA 在“本地工作流参数”内调整，需要工作流已配置加载节点。']
  ],tip:'视频在创作栏切换到视频生成，需要另外接好支持视频的服务或即梦 CLI；图片模型不会自动变成视频模型。',example:'雨后的小巷，一只橘猫坐在窗边，暖色灯光映在湿润石板上，中景，写实摄影。'},
  {name:'配音与音乐',title:'同一个声音入口，两种创作',intro:'在音频生成中，选择的模型决定你是在做配音，还是做音乐。',steps:[
    ['配音：输入要朗读的话','选择 VoiceStudio 或语音 API，选好音色后填写朗读文本。只有支持目标时长的语音模型才显示时长设置；实际长度可能略有不同。'],
    ['音乐：描述风格与歌词','选择 ACE-Step、YuE2 或 MiniMax 音乐模型，描述曲风、乐器和情绪。歌曲填写歌词，也可点击“写歌词 / 编曲”调用已配置的文本 API，检查后填入创作栏。'],
    ['试听、裁剪、导出','点音频卡片的“编辑音频”，拖动波形选区或输入起止秒数，设置淡入淡出后保存新版本。原文件保留；A/B 对比和 ACE 改编、局部重做收在“更多操作”。']
  ],tip:'第一次配乐可先试 ACE-Step 的 30 秒纯音乐。Viasgen-AI Studio当前的 YuE2 入口只开放带歌词歌曲。改编与局部重做是实验功能，续写、分轨和保旋律翻唱尚未接入。',example:'温暖的纯音乐配乐，柔和钢琴与木吉他，轻打击乐，舒缓、明亮，适合生活记录短片。'},
  {name:'画布与助手',title:'熟悉以后，再把步骤连起来',intro:'画布与瀑布流共用项目素材和任务记录；每个画布生成节点有自己的参数。切换模式不等于同步编辑框内容。',steps:[
    ['用画布组织素材','顶部切换“画布”，双击空白处或用底部加号添加节点。素材可以从项目素材面板拖进去。'],
    ['连线传递内容','从节点连接点拖到下游节点，传递文本或支持的参考素材。例如：文本节点 → 图片生成节点。选中生成节点后，在其参数栏检查输入再生成。'],
    ['让创作助手帮忙准备','顶部“创作助手”可以写提示词、歌词和分镜，或使用技能模板。本地 Agent 需先在设置中检测并连接；它提出的方案要由你放入画布后再提交生成。']
  ],tip:'即梦 CLI 在“设置与连接 → CLI 与工具”检测。使用时先预览调用，再确认提交；不需要为每一种工具都另建一个 Agent。'},
  {name:'保存与排错',title:'知道结果在哪，就放心创作',intro:'项目修改自动保存。生成失败时先查看“创作任务”的错误信息，再决定是否重试。',steps:[
    ['保存与备份','留意顶部保存状态。完整备份请在“设置与连接 → 项目与存储”找到数据目录，关闭Viasgen-AI Studio后复制整个目录。“导出项目结构”不包含素材文件。'],
    ['找到刚生成的结果','进入瀑布流项目会定位到最新位置；右侧小箭头可以回到最顶或最新。结果也能从“创作任务”和“项目素材”找到。'],
    ['随时回来查','侧栏底部“使用教程”可以重看；画布或收起侧栏时，顶部的小问号也能打开。完成或跳过后，不会每次启动都弹出。']
  ],faq:[
    ['没有可选模型？','检查“设置与连接”中是否添加、启用并保存了服务；模型还需要支持当前创作模式。'],
    ['一直排队或提示连接失败？','检查对应后台是否在线。ComfyUI 的图片和音乐共用队列，已有任务时需要等待；不要反复点击生成。'],
    ['音乐时长改了，为什么还是很短？','YuE2 和 MiniMax 的时长是生成上限，不是必须生成到的长度。模型可能自行提前结束；在生成记录展开“音乐输入与时长”，可核对实际提交的描述、上限与新结果的真实长度。'],
    ['想停止生成？','到“创作任务”停止本地接收。ComfyUI 已提交的任务仍需到其队列管理；云端任务也不保证因此取消计费。'],
    ['音频编辑打不开？','编辑功能需要安装 FFmpeg 和 ffprobe 并让系统能找到它们；当前支持最长 10 分钟的音频。公司用户可请管理员检查环境。'],
    ['关闭窗口，后台会一起关闭吗？','不会。退出Viasgen-AI Studio会保留后台；不用时可在“后台引擎”关闭由Viasgen-AI Studio启动的服务。外部启动的服务需要在原窗口关闭。']
  ]}
]

export default function Tutorial({close,settings}:{close:()=>void;settings:()=>void}){
  const [environment,setEnvironment]=useState('正在检查应用与本机依赖…')
  useEffect(()=>{let live=true;request('POST','/api/install/detect',{}).then(r=>{if(live)setEnvironment(`应用运行环境就绪 · 检测到 ${r.engines.filter((e:{installed:boolean})=>e.installed).length} 个后台环境 · ${r.ffmpeg&&r.ffprobe?'音频编辑工具已找到':'音频编辑工具可按需安装'}`)}).catch(()=>{if(live)setEnvironment('可在设置中的“依赖与安装”重新检测')});return()=>{live=false}},[])
  const [index,setIndex]=useState(0),[copied,setCopied]=useState(''),dialog=useRef<HTMLElement>(null),body=useRef<HTMLDivElement>(null)
  const chapter=chapters[index],last=index===chapters.length-1
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close()}
      if(e.key==='Tab'){
        const items=[...dialog.current!.querySelectorAll<HTMLElement>('button,a,input,select,textarea,summary,[tabindex="0"]')].filter(e=>e.offsetParent!==null&&!e.hasAttribute('disabled'))
        const first=items[0],last=items.at(-1)
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
      }
    }
    window.addEventListener('keydown',key,true)
    return()=>{window.removeEventListener('keydown',key,true);previous?.focus()}
  },[close])
  useEffect(()=>{body.current?.scrollTo(0,0);setCopied('')},[index])
  return <div className="modal-backdrop tutorial-backdrop"><section ref={dialog} className="tutorial-dialog" role="dialog" aria-modal="true" aria-label="Viasgen-AI Studio使用教程">
    <header><div><HelpCircle size={18}/><span>使用教程</span><small>按自己的节奏来</small></div><button className="icon-button" aria-label="关闭使用教程" onClick={close}><X size={20}/></button></header>
    <div className="tutorial-layout"><nav aria-label="教程章节">{chapters.map((c,i)=><button key={c.name} aria-current={index===i?'step':undefined} onClick={()=>setIndex(i)}><span>{String(i+1).padStart(2,'0')}</span>{c.name}</button>)}</nav>
    <div className="tutorial-body" ref={body}><small className="tutorial-count">{index+1} / {chapters.length}</small><h2>{chapter.title}</h2><p className="tutorial-intro">{chapter.intro}</p>
    {index===0&&<div className="tutorial-tip"><p role="status">{environment}</p><button className="button" onClick={()=>{sessionStorage.setItem('studio-open-installer','1');settings()}}>检测与安装可选依赖<ArrowRight size={14}/></button><p>只使用 API 可跳过本地引擎。未点击确认前，不下载任何模型。</p></div>}
<ol>{chapter.steps.map(([title,text],i)=><li key={title}><span>{i+1}</span><div><h3>{title}</h3><p>{text}</p></div></li>)}</ol>
    {chapter.example&&<div className="tutorial-example"><div><b>可以试试这样描述</b><button className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(chapter.example!);setCopied('已复制，可粘贴到创作栏')}catch{setCopied('请选中下方文字复制')}}}><Copy size={13}/>复制示例</button></div><p>{chapter.example}</p>{copied&&<small role="status">{copied}</small>}</div>}
    {chapter.tip&&<p className="tutorial-tip">{chapter.tip}</p>}{index===1&&<button className="button" onClick={settings}>打开设置与连接<ArrowRight size={14}/></button>}
    {chapter.faq&&<div className="tutorial-faq"><h3>遇到问题时</h3>{chapter.faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>}
    </div></div><footer><button className="text-button" onClick={close}>暂时跳过</button><div><button className="button" disabled={!index} onClick={()=>setIndex(index-1)}><ArrowLeft size={15}/>上一步</button><button className="button primary" onClick={()=>last?close():setIndex(index+1)}>{last?<><Check size={15}/>开始创作</>:<>下一步<ArrowRight size={15}/></>}</button></div></footer>
  </section></div>
}
