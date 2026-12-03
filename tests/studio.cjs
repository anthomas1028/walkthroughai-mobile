const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
global.indexedDB=require('fake-indexeddb').indexedDB
function load(file,deps={}){
 const exports={}
 const code=ts.transpileModule(fs.readFileSync('lib/studio/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 Function('exports','require',code)(exports,k=>deps[k])
 return exports
}
async function test(){
 const io=load('io.web'),{showStudio}=load('visibility')
 assert.equal(showStudio(undefined),false)
 assert.equal(showStudio('another-account'),false)
 const {local,records,delivery}=load('model',{'./io':io})
 await Promise.all([local('a','j','first'),local('a','j','second')])
 assert.equal(await local('a','j'),'second')
 assert.equal(await local('b','j'),null)
 await local('a','j',null)
 assert.equal(await local('a','j'),null)
 const j={kind:'serial',fee:'private amount',instructions:'internal only',fields:['Asset tag','Device','Serial number'],sources:[{name:'one.jpg',page:1,image:'photo',text:'private text',rows:[{values:['001','A','ab12'],review:true},{values:['002','B',' AB12 '],review:false},{values:['003','C',''],review:true}]}]}
 assert.deepEqual(records(j).map(x=>[x.duplicate,x.missing]),[[true,false],[true,false],[false,true]])
 j.sources[0].rows[1].omit=true
 assert.equal(records(j)[0].duplicate,false)
 const out=delivery(j)
 assert.equal(out.sources[0].rows.length,2)
 assert.doesNotMatch(JSON.stringify(out),/private|internal only|002/)
 console.log('Draft separation, save order, deletion, flags and export filtering passed.')
}
test().catch(e=>{console.error(e);process.exitCode=1})
