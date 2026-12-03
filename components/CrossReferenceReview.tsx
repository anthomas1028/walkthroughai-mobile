import { palette } from "../constants/workspace";
import {useEffect, useRef, useState} from 'react';
import {Pressable, Text, TextInput, View} from 'react-native';
import {apiFetch, API_BASE_URL} from '../lib/api';
import type {FastenalMatch} from '../lib/part-photos';
import {FastenalPart} from './FastenalPart';

type Item = {
  id:number; vendor?:string|null; vendor_part_number?:string|null;
  manufacturer?:string|null; manufacturer_part_number?:string|null; fastenal_part_number?:string|null;
};

export function CrossReferenceReview({item, match, onSaved, onResearched}: {item:Item; match?:FastenalMatch|null; onSaved:()=>void; onResearched:()=>void}) {
  const [draft,setDraft] = useState<string|null>(null);
  const [found,setFound] = useState<FastenalMatch|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const supplier=item.vendor && item.vendor_part_number;
  const model=item.manufacturer && item.manufacturer_part_number;
  if (!supplier && !model) return null;
  const current=found || match;
  const endpoint=API_BASE_URL+'/api/walkthrough-items/'+item.id;
  const button=(text:string, action:()=>void)=><Pressable accessibilityRole="button" disabled={busy} onPress={action}
    style={{minHeight:44,justifyContent:'center',alignSelf:'flex-start'}}>
    <Text style={{color:busy?palette.muted:palette.link,fontWeight:'700'}}>{text}</Text></Pressable>;

  async function find() {
    setBusy(true);setMessage('Looking up the part number…');
    try {
      for(let attempt=0;attempt<75 && mounted.current;attempt++) {
        const response=await apiFetch(endpoint+'/cross-reference-search',{method:attempt?'GET':'POST'});
        const result=await response.json();
        if(!response.ok) throw new Error(result.error || 'Catalog research could not finish.');
        if(!mounted.current)return;
        if(result.status==='complete'){setFound(result.match);setMessage('');onResearched();return;}
        await new Promise(resolve=>setTimeout(resolve,2500));
      }
      if(mounted.current)setMessage('Research is still pending. Check again shortly.');
    } catch(err){if(mounted.current)setMessage(err instanceof Error?err.message:'Could not look up this part.');}
    finally{if(mounted.current)setBusy(false);}
  }
  async function save() {
    const number=draft?.trim() || '';
    if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(number)){setMessage('Enter a valid Fastenal number.');return;}
    setBusy(true);setMessage('');
    try{
      const response=await apiFetch(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({verify_cross_reference:true,fastenal_part_number:number,was_edited:true,
          previous_fields:{vendor:item.vendor||'',vendor_part_number:item.vendor_part_number||'',manufacturer:item.manufacturer||'',
            manufacturer_part_number:item.manufacturer_part_number||'',fastenal_part_number:item.fastenal_part_number||''}})});
      const result=await response.json();
      if(!response.ok || !result.success)throw new Error(result.error || 'Could not save the cross-reference.');
      if(mounted.current)onSaved();
    }catch(err){if(mounted.current)setMessage(err instanceof Error?err.message:'Could not save the cross-reference.');}
    finally{if(mounted.current)setBusy(false);}
  }
  const canSearch=!!model || ['GRAINGER','ULINE'].includes(item.vendor?.trim().toUpperCase()||'');
  return <View style={{gap:4}}>
    {found && <FastenalPart match={found}/>}
    {!current && canSearch && button('Find Fastenal number',()=>void find())}
    {draft===null ? button(current?.label==='Verified cross-reference'?'Change verified cross-reference':'Verify a Fastenal number',()=>{
      setMessage('');setDraft(item.fastenal_part_number || current?.sku || '');
    }) : <View style={{gap:4}}>
      <Text style={{color:palette.ink}}>Verified Fastenal number for {supplier ? item.vendor+' '+supplier : item.manufacturer+' '+model}</Text>
      <TextInput accessibilityLabel="Verified Fastenal number" value={draft} editable={!busy} onChangeText={setDraft}
        autoCapitalize="characters" autoCorrect={false} style={{color:palette.ink,backgroundColor:palette.paper,minHeight:44,padding:10}}/>
      <Text style={{color:palette.ink}}>Saving makes this number available for the same part in future walkthroughs in your workspace.</Text>
      {button('Save verified cross-reference',()=>void save())}{button('Cancel',()=>{setDraft(null);setMessage('');})}
    </View>}
    {message ? <Text accessibilityLiveRegion="polite" style={{color:palette.warning}}>{message}</Text> : null}
  </View>;
}
