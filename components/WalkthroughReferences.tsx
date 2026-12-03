import { palette } from "../constants/workspace";
import {useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {referenceMatch, referenceStatus, referenceStatuses, type ReferenceItem, type ReferenceStatus} from '../lib/cross-reference-status';

type Counts = Record<ReferenceStatus, number>;

export function ReferenceOverview({counts, onOpen}: {counts: Counts; onOpen: () => void}) {
  const status = referenceStatuses.filter(key => counts[key] > 0).map(key => counts[key]+' '+key.toLowerCase()).join(' · ');
  return <Pressable accessibilityRole="button" onPress={onOpen} style={styles.overview}>
    <View style={styles.copy}>
      <Text style={styles.title}>Fastenal cross-references</Text>
      <Text style={styles.meta}>{status || 'No inventory items'}</Text>
    </View>
    <Text style={styles.arrow}>›</Text>
  </Pressable>;
}

export function WalkthroughReferences<T extends ReferenceItem>({items,counts,onOpen}: {items:T[];counts:Counts;onOpen:(item:T)=>void}) {
  const [chosen,setChosen] = useState<ReferenceStatus|'All'|null>(null);
  const [query,setQuery] = useState('');
  const [limit,setLimit] = useState(40);
  const term=query.trim().toLowerCase();
  const active=chosen || (term ? 'All' : referenceStatuses.find(s=>counts[s]>0) || 'All');
  const visible=items.filter(item=>{
    if (active!=='All' && referenceStatus(item)!==active) return false;
    const number=referenceMatch(item)?.sku;
    return !term || [item.vendor_part_number,item.manufacturer_part_number,number,item.description,item.vendor,item.manufacturer]
      .some(value=>value?.toLowerCase().includes(term));
  });
  return <View style={styles.panel}>
    <TextInput style={styles.search} accessibilityLabel="Search cross-references" placeholder="Search part number or description"
      placeholderTextColor={palette.faint} autoCorrect={false} value={query} onChangeText={text=>{setQuery(text);setChosen(null);setLimit(40);}}/>
    <View style={styles.filters}>
      {(['All',...referenceStatuses] as const).filter(key=>key==='All' || counts[key]>0).map(key=>
        <Pressable key={key} accessibilityRole="button" accessibilityState={{selected:key===active}} onPress={()=>{setChosen(key);setLimit(40);}}
          style={[styles.filter,key===active && styles.active]}>
          <Text style={styles.filterLabel}>{key} · {key==='All'?items.length:counts[key]}</Text>
        </Pressable>
      )}
    </View>
    {visible.slice(0,limit).map(item=>{
      const match=referenceMatch(item);
      const source=[item.vendor && item.vendor_part_number && item.vendor+' '+item.vendor_part_number,
        item.manufacturer && item.manufacturer_part_number && item.manufacturer+' '+item.manufacturer_part_number].filter(Boolean).join(' · ');
      return <Pressable accessibilityRole="button" key={item.id} onPress={()=>onOpen(item)} style={styles.row}>
        <View style={styles.copy}>
          <Text style={styles.meta}>Line {item.item_number || '—'} · {referenceStatus(item)}</Text>
          <Text style={styles.number}>{source || item.description || 'Unidentified part'}</Text>
          {source && item.description ? <Text style={styles.meta} numberOfLines={2}>{item.description}</Text> : null}
          {match?.sku ? <Text style={styles.result}>Fastenal # {match.sku}</Text> : null}
          {match?.reason ? <Text style={styles.meta}>{match.reason}</Text> : null}
        </View><Text style={styles.arrow}>›</Text>
      </Pressable>;
    })}
    {!visible.length && <Text style={styles.meta}>No parts match this selection.</Text>}
    {visible.length>limit && <Pressable accessibilityRole="button" style={styles.filter} onPress={()=>setLimit(limit+40)}><Text style={styles.filterLabel}>Show more parts</Text></Pressable>}
  </View>;
}

const styles=StyleSheet.create({
  overview:{flexDirection:'row',alignItems:'center',gap:12,padding:16,borderRadius:14,backgroundColor:palette.paper,borderWidth:1,borderColor:palette.line,marginVertical:10},
  title:{fontSize:18,fontWeight:'700',color:palette.ink}, meta:{color:palette.muted,fontSize:14,lineHeight:20},
  copy:{flex:1,minWidth:0,gap:4},arrow:{fontSize:26,color:palette.link},panel:{gap:12},
  search:{padding:12,backgroundColor:palette.paper,borderColor:palette.field,borderWidth:1,color:palette.ink,borderRadius:9,minHeight:46},
  filters:{flexDirection:'row',flexWrap:'wrap',gap:6},filter:{paddingHorizontal:12,minHeight:44,justifyContent:'center',borderRadius:8,backgroundColor:palette.tint},
  active:{backgroundColor:palette.selected,borderColor:palette.blue,borderWidth:1},filterLabel:{color:palette.ink,fontSize:14,fontWeight:'600'},
  row:{flexDirection:'row',alignItems:'center',gap:10,padding:14,borderRadius:12,backgroundColor:palette.paper},
  number:{color:palette.ink,fontSize:16,fontWeight:'700'},result:{color:palette.muted,fontSize:16,fontWeight:'700'},
});
