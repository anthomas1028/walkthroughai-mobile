import { palette } from "../constants/workspace";
import {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {apiFetch, API_BASE_URL} from '../lib/api';

type Coverage = {
  total:number; candidates:number; needs_review:number; unresolved:number; failed:number;
  pending:number; active:number; paused:number; new_parts:number; missing_lines:number; enabled:boolean;
};

export function ReportCatalogLookup({walkthroughId, refresh}: {walkthroughId:number; refresh:()=>void}) {
  const [stats,setStats] = useState<Coverage|null>(null);
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const [reload,setReload] = useState(0);
  const latest = useRef(refresh);
  latest.current = refresh;
  const endpoint = API_BASE_URL+'/api/walkthroughs/'+walkthroughId+'/cross-reference-search';
  const read = useCallback(async (post=false,retry=false,progressOnly=false) => {
    const response=await apiFetch(endpoint+(progressOnly?'?progress=1':''),post ? {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({retry})} : {});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error || 'Could not load report lookup.');
    return result as Coverage;
  },[endpoint]);
  useEffect(()=>{
    let open=true;
    let timer:ReturnType<typeof setTimeout>;
    let previous=-1;
    let lastRefresh=0;
    let progressOnly=false;
    async function poll() {
      try {
        const result=await read(false,false,progressOnly);
        if(!open)return;
        setStats(old=>old?{...old,...result}:result);setError('');
        const finished=result.candidates+result.unresolved;
        const running=result.pending+result.active>0;
        if(finished!==previous && finished>0 && (!running || Date.now()-lastRefresh>=60000)){
          latest.current();previous=finished;lastRefresh=Date.now();
        }
        if(running){progressOnly=true;timer=setTimeout(poll,10000);}
        else if(progressOnly){progressOnly=false;timer=setTimeout(poll,0);}
      } catch(e) {
        if(open){setError(e instanceof Error?e.message:'Could not load progress.');timer=setTimeout(poll,20000);}
      }
    }
    void poll();
    return ()=>{open=false;clearTimeout(timer);};
  },[read,reload]);

  async function start(retry:boolean) {
    setSaving(true);
    try {setStats(await read(true,retry));setError('');setReload(v=>v+1);}
    catch(e){setError(e instanceof Error?e.message:'Could not start report lookup.');}
    finally{setSaving(false);}
  }
  const retry=!!stats && stats.failed+stats.paused>0;
  const running=!!stats && stats.pending+stats.active>0;
  const finished=stats ? stats.candidates+stats.unresolved+stats.failed : 0;
  return <View style={styles.panel}>
    <Text style={styles.title}>Full-report lookup</Text>
    {stats && stats.total>0 && <>
      <Text accessibilityLiveRegion="polite" style={styles.primary}>{finished} of {stats.total} unique parts processed</Text>
      <Text style={styles.detail}>{stats.candidates} with a Fastenal suggestion · {stats.needs_review} of those need review · {stats.unresolved} unresolved</Text>
      {!!stats.failed && <Text style={styles.detail}>{stats.failed} searches failed.</Text>}
      {!!stats.paused && <Text style={styles.detail}>{stats.paused} searches paused after the lookup service encountered errors.</Text>}
    </>}
    {stats && !stats.enabled && <Text style={styles.detail}>Online lookup is paused.</Text>}
    {running && <Text style={styles.detail}>Lookup continues after you close this report.</Text>}
    {stats && !stats.total && !stats.new_parts && <Text style={styles.detail}>No new identifiers are ready for lookup.</Text>}
    {!!stats?.missing_lines && <Text style={styles.detail}>{stats.missing_lines} lines need a supported vendor number or a manufacturer and model.</Text>}
    {stats && stats.enabled && (stats.new_parts>0 || retry) &&
      <Pressable accessibilityRole="button" disabled={saving} style={styles.button} onPress={()=>void start(retry)}>
        <Text style={styles.buttonText}>{saving?'Starting…':retry?'Retry unfinished searches':stats.total?'Look up '+stats.new_parts+' additional parts':'Look up '+stats.new_parts+' unique parts'}</Text>
      </Pressable>}
    {!stats && !error && <Text style={styles.detail}>Checking report…</Text>}
    {!!error && <Text accessibilityLiveRegion="polite" style={styles.detail}>{error}</Text>}
  </View>;
}

const styles=StyleSheet.create({
  panel:{gap:6,padding:16,backgroundColor:palette.paper,borderColor:palette.line,borderWidth:1,borderRadius:12},
  title:{fontSize:18,fontWeight:'700',color:palette.ink},primary:{fontSize:16,color:palette.ink},
  detail:{fontSize:14,lineHeight:20,color:palette.muted},button:{alignSelf:'flex-start',minHeight:44,
    justifyContent:'center',paddingHorizontal:14,backgroundColor:palette.blue,borderRadius:8,marginTop:4},
  buttonText:{color:palette.paper,fontWeight:'700'},
});
