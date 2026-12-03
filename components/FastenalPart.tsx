import { palette } from "../constants/workspace";
import { Linking, Pressable, Text, View } from 'react-native';
import { Alert } from '../lib/alerts';
import type { FastenalMatch } from '../lib/part-photos';

function EvidenceLink({url, label}: {url?: string | null; label: string}) {
  if (!url?.startsWith('https://')) return null;
  return <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(url).catch(() => Alert.alert('Could not open link', label))}
    style={{minHeight:44,justifyContent:'center',alignSelf:'flex-start'}}>
    <Text style={{color:palette.link,textDecorationLine:'underline'}}>{label}</Text>
  </Pressable>;
}

export function FastenalPart({match}: {match?: FastenalMatch | null}) {
  if (!match) return null;
  const hasNumber = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(match.sku || '');
  if (!hasNumber && !match.reason) return null;
  const proposed = ['Suggested equivalent','Suggested Equivalent','Needs review'].includes(match.label);
  return <View style={{alignSelf:'stretch',paddingVertical:4}}>
    <Text style={{color:palette.muted,fontSize:13,fontWeight:'700'}}>{match.label}</Text>
    {hasNumber && <EvidenceLink url={'https://www.fastenal.com/product/details/' + match.sku}
      label={(proposed ? 'Suggested Fastenal # ' : 'Fastenal # ') + match.sku} />}
    {match.specification ? <Text style={{color:palette.ink,lineHeight:19}}>{match.specification}</Text> : null}
    {match.reason ? <Text style={{color:palette.muted,lineHeight:19}}>{match.reason}</Text> : null}
    {match.reason && <View style={{flexDirection:'row',flexWrap:'wrap',columnGap:18}}>
      <EvidenceLink url={match.supplier_url} label="Supplier evidence" />
      <EvidenceLink url={match.source_url} label="Fastenal evidence" />
      {match.alternatives?.map(candidate=><EvidenceLink key={candidate.sku} url={candidate.url} label={'Compare ' + candidate.sku} />)}
    </View>}
  </View>;
}
