import React, {useEffect, useMemo, useState} from 'react';
import {Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const supabase = SUPABASE_URL && SUPABASE_ANON_KEY
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }
    })
  : null;

const STORE='gestion-pro-vetements-v2';
const blank={products:[],sales:[],purchases:[],expenses:[]};
const id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const n=v=>{
 const raw=String(v??'0').trim().replace(/[€\s]/g,'');
 if(!raw)return 0;
 let value=raw;
 if(value.includes(',')&&value.includes('.')){
   value=value.lastIndexOf(',')>value.lastIndexOf('.')?value.replace(/\./g,'').replace(',','.'):value.replace(/,/g,'');
 }else if(value.includes(',')){value=value.replace(',','.');}
 const parsed=Number(value);return Number.isFinite(parsed)?parsed:0;
};
const eur=v=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(Number(v||0));
const dateNow=()=>new Date().toISOString().slice(0,10);
const season=d=>{const m=Number((d||dateNow()).slice(5,7));return (m>=3&&m<=8)?'Printemps-été':'Automne-hiver';};
const csv=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
function parseCSV(src){
 const lines=src.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim()); if(!lines.length)return [];
 const sep=(lines[0].match(/;/g)||[]).length >= (lines[0].match(/,/g)||[]).length?';':',';
 const line=s=>{let a=[],v='',q=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'&&s[i+1]==='"'&&q){v+='"';i++;}else if(c==='"')q=!q;else if(c===sep&&!q){a.push(v.trim());v='';}else v+=c;}a.push(v.trim());return a;};
 const h=line(lines[0]).map(x=>x.toLowerCase().trim());
 return lines.slice(1).map(l=>{let a=line(l),o={};h.forEach((k,i)=>o[k]=a[i]??'');return o;});
}
export default function App(){
 const [db,setDb]=useState(blank),[loaded,setLoaded]=useState(false),[tab,setTab]=useState('Accueil');
 const [session,setSession]=useState(null),[authEmail,setAuthEmail]=useState(''),[authPassword,setAuthPassword]=useState('');
 const [authBusy,setAuthBusy]=useState(false),[syncState,setSyncState]=useState('Non configuré'),[syncBusy,setSyncBusy]=useState(false);
 const [lastCloudUpdate,setLastCloudUpdate]=useState(null);
 const [f,setF]=useState({name:'',brand:'',category:'Haut',size:'M',color:'Noir',ref:'',season:'Printemps-été',qty:'1',buy:'0',sell:'0',supplier:''});
 const [sale,setSale]=useState({productId:'',qty:'1',price:'',fees:'0'});
 const [buy,setBuy]=useState({productId:'',qty:'1',cost:'',supplier:''});
 const [expense,setExpense]=useState({label:'',amount:'0'});
 const upd=(k,v)=>setF(x=>({...x,[k]:v}));
 useEffect(()=>{(async()=>{try{let raw=await AsyncStorage.getItem(STORE);if(raw)setDb(JSON.parse(raw));}catch(e){Alert.alert('Erreur','Lecture locale impossible.');}finally{setLoaded(true);}})();},[]);
 useEffect(()=>{if(loaded){AsyncStorage.setItem(STORE,JSON.stringify(db)).catch(()=>Alert.alert('Erreur','Sauvegarde locale impossible.'));AsyncStorage.setItem(STORE+'_updated',String(Date.now())).catch(()=>{});}},[db,loaded]);
 useEffect(()=>{
  if(!supabase){setSyncState('Cloud à configurer');return;}
  supabase.auth.getSession().then(({data})=>setSession(data.session||null));
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next));
  return ()=>subscription.unsubscribe();
 },[]);
 const signIn=async()=>{
  if(!supabase){Alert.alert('Configuration nécessaire','Ajoutez les identifiants Supabase dans le fichier .env puis relancez le projet.');return;}
  if(!authEmail.trim()||!authPassword){Alert.alert('Connexion','Renseignez votre e-mail et votre mot de passe.');return;}
  setAuthBusy(true);
  try{const {error}=await supabase.auth.signInWithPassword({email:authEmail.trim(),password:authPassword});if(error)throw error;Alert.alert('Connecté','Votre compte est connecté.');}
  catch(e){Alert.alert('Connexion impossible',e.message||String(e));}
  finally{setAuthBusy(false);}
 };
 const signUp=async()=>{
  if(!supabase){Alert.alert('Configuration nécessaire','Ajoutez les identifiants Supabase dans le fichier .env puis relancez le projet.');return;}
  if(!authEmail.trim()||authPassword.length<8){Alert.alert('Inscription','Renseignez un e-mail et un mot de passe de 8 caractères minimum.');return;}
  setAuthBusy(true);
  try{const {data,error}=await supabase.auth.signUp({email:authEmail.trim(),password:authPassword});if(error)throw error;if(!data.session)Alert.alert('Vérification e-mail','Consultez votre boîte mail pour confirmer votre inscription.');else Alert.alert('Compte créé','Votre compte est prêt.');}
  catch(e){Alert.alert('Inscription impossible',e.message||String(e));}
  finally{setAuthBusy(false);}
 };
 const signOut=async()=>{if(!supabase)return;const {error}=await supabase.auth.signOut();if(error)Alert.alert('Erreur',error.message);else setSyncState('Déconnecté');};
 const syncNow=async()=>{
  if(!supabase||!session?.user){Alert.alert('Synchronisation','Configurez le cloud et connectez-vous avant de synchroniser.');return;}
  setSyncBusy(true);setSyncState('Synchronisation…');
  try{
   const {data:remote,error:readError}=await supabase.from('business_data').select('payload,updated_at').eq('user_id',session.user.id).maybeSingle();
   if(readError)throw readError;
   const localStamp=Number(await AsyncStorage.getItem(STORE+'_updated')||0);
   const remoteStamp=remote?.updated_at?new Date(remote.updated_at).getTime():0;
   if(remote && remoteStamp>localStamp){
     setDb({...blank,...remote.payload});
     await AsyncStorage.setItem(STORE+'_updated',String(remoteStamp));
     setLastCloudUpdate(remote.updated_at);
     setSyncState('Données cloud récupérées');
   } else {
     const now=new Date().toISOString();
     const {error:writeError}=await supabase.from('business_data').upsert({user_id:session.user.id,payload:db,updated_at:now},{onConflict:'user_id'});
     if(writeError)throw writeError;
     const stamp=Date.now();await AsyncStorage.setItem(STORE+'_updated',String(stamp));
     setLastCloudUpdate(now);setSyncState('Sauvegarde cloud effectuée');
   }
  }catch(e){setSyncState('Échec de synchronisation');Alert.alert('Synchronisation impossible',e.message||String(e));}
  finally{setSyncBusy(false);}
 };

 const products=db.products;
 const revenue=db.sales.reduce((s,x)=>s+x.qty*x.price,0);
 const cogs=db.sales.reduce((s,x)=>s+x.qty*x.cost,0);
 const saleFees=db.sales.reduce((s,x)=>s+x.fees,0);
 const expenses=db.expenses.reduce((s,x)=>s+x.amount,0);
 const gross=revenue-cogs, net=gross-saleFees-expenses;
 const inventory=products.reduce((s,p)=>s+p.qty*p.buy,0);
 const monthStats=useMemo(()=>{let o={};db.sales.forEach(x=>{let k=x.date.slice(0,7);o[k]=(o[k]||0)+x.qty*x.price;});return Object.entries(o).sort((a,b)=>b[0].localeCompare(a[0]));},[db.sales]);
 const seasonStats=useMemo(()=>{let o={};db.sales.forEach(x=>{let k=season(x.date);o[k]=(o[k]||0)+x.qty*x.price;});return Object.entries(o);},[db.sales]);
 const setField=(obj,setter,k,v)=>setter(x=>({...x,[k]:v}));
 const addProduct=()=>{
  if(!f.name.trim()||n(f.qty)<=0){Alert.alert('Informations manquantes','Indique au minimum le nom et une quantité positive.');return;}
  const p={id:id(),...f,qty:n(f.qty),buy:n(f.buy),sell:n(f.sell),created:dateNow()};
  setDb(d=>({...d,products:[p,...d.products]}));setF({...f,name:'',ref:'',qty:'1',buy:'0',sell:'0',supplier:''});
  Alert.alert('Article ajouté','La fiche vêtement est enregistrée.');
 };
 const addSale=()=>{
  const p=products.find(x=>x.id===sale.productId),q=n(sale.qty),price=n(sale.price||p?.sell),fees=n(sale.fees);
  if(!p||q<=0||q>p.qty){Alert.alert('Stock insuffisant','Choisis un article disponible et une quantité valide.');return;}
  const item={id:id(),date:dateNow(),productId:p.id,product:p.name,brand:p.brand,size:p.size,color:p.color,qty:q,price,cost:p.buy,fees};
  setDb(d=>({...d,sales:[item,...d.sales],products:d.products.map(x=>x.id===p.id?{...x,qty:x.qty-q}:x)}));
  setSale({productId:'',qty:'1',price:'',fees:'0'});Alert.alert('Vente enregistrée','Le stock et les indicateurs sont actualisés.');
 };
 const addPurchase=()=>{
  const p=products.find(x=>x.id===buy.productId),q=n(buy.qty),cost=n(buy.cost||p?.buy);
  if(!p||q<=0){Alert.alert('Erreur','Choisis un vêtement et une quantité valide.');return;}
  const item={id:id(),date:dateNow(),productId:p.id,product:p.name,brand:p.brand,size:p.size,color:p.color,qty:q,cost,supplier:buy.supplier||p.supplier,total:q*cost};
  setDb(d=>({...d,purchases:[item,...d.purchases],products:d.products.map(x=>x.id===p.id?{...x,qty:x.qty+q,buy:cost}:x)}));
  setBuy({productId:'',qty:'1',cost:'',supplier:''});Alert.alert('Achat enregistré','Les quantités en stock sont augmentées.');
 };
 const addExpense=()=>{if(!expense.label.trim()||n(expense.amount)<=0)return;setDb(d=>({...d,expenses:[{id:id(),date:dateNow(),label:expense.label,amount:n(expense.amount)},...d.expenses]}));setExpense({label:'',amount:'0'});};
 const exportFile=async(name,content)=>{try{const uri=FileSystem.cacheDirectory+name;await FileSystem.writeAsStringAsync(uri,content,{encoding:FileSystem.EncodingType.UTF8});if(await Sharing.isAvailableAsync())await Sharing.shareAsync(uri);else Alert.alert('Export','Fichier créé dans le cache.');}catch(e){Alert.alert('Export impossible',String(e));}};
 const exportJSON=()=>exportFile('gestion-pro-sauvegarde.json',JSON.stringify(db,null,2));
 const exportCSV=(type)=>{
  const rows=type==='ventes'?db.sales:db.purchases;
  const header=type==='ventes'?['date','produit','marque','taille','couleur','quantite','prix_vente','cout_achat','frais']:['date','produit','marque','taille','couleur','quantite','cout_unitaire','fournisseur'];
  const keys=type==='ventes'?['date','product','brand','size','color','qty','price','cost','fees']:['date','product','brand','size','color','qty','cost','supplier'];
  exportFile(type+'.csv',[header.join(';'),...rows.map(r=>keys.map(k=>csv(r[k])).join(';'))].join('\n'));
 };
   const importData=async()=>{
  try{
   const picked=await DocumentPicker.getDocumentAsync({type:['text/csv','text/comma-separated-values','application/json','text/plain','application/octet-stream'],copyToCacheDirectory:true});
   if(picked.canceled||!picked.assets?.length)return;
   const asset=picked.assets[0];
   const content=await FileSystem.readAsStringAsync(asset.uri,{encoding:FileSystem.EncodingType.UTF8});
   const filename=(asset.name||'').toLowerCase();
   if(filename.endsWith('.json')||content.trim().startsWith('{')){
    const parsed=JSON.parse(content);
    const looksLikeBackup=parsed&&typeof parsed==='object'&&['products','sales','purchases','expenses'].some(k=>Array.isArray(parsed[k]));
    if(looksLikeBackup){
     Alert.alert('Restaurer la sauvegarde ?','Les données actuelles seront remplacées par cette sauvegarde.',[
      {text:'Annuler',style:'cancel'},
      {text:'Restaurer',onPress:()=>setDb({products:Array.isArray(parsed.products)?parsed.products:[],sales:Array.isArray(parsed.sales)?parsed.sales:[],purchases:Array.isArray(parsed.purchases)?parsed.purchases:[],expenses:Array.isArray(parsed.expenses)?parsed.expenses:[]})}
     ]);
     return;
    }
    throw Error('Ce fichier JSON ne contient pas une sauvegarde Gestion Pro reconnue.');
   }
   const rows=parseCSV(content);
   if(!rows.length)throw Error('Le fichier CSV est vide ou ne contient aucune ligne.');
   const normKey=k=>String(k||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
   const get=(r,names)=>{for(const name of names){const key=normKey(name);const found=Object.keys(r).find(k=>normKey(k)===key);if(found&&String(r[found]??'').trim()!=='')return r[found];}return '';};
   const has=(names)=>rows.some(r=>names.some(name=>Object.keys(r).some(k=>normKey(k)===normKey(name))));
   const hasSalePrice=has(['prix_vente','prix vente','price','sale_price','prix']);
   const hasPurchaseClue=has(['fournisseur','supplier','cout_unitaire','coût unitaire','purchase_cost']);
   const hasStockClue=has(['stock','stock_actuel','quantite_stock','quantity_stock','prix_achat','buy','prix_vente_conseille']);
   const type=hasSalePrice?'sales':(hasPurchaseClue?'purchases':(hasStockClue?'products':'unknown'));
   if(type==='unknown')throw Error('Type de fichier non reconnu. Ajoute des colonnes explicites : prix_vente pour les ventes, fournisseur ou cout_unitaire pour les achats, ou stock/prix_achat pour le stock.');
   const valid=rows.map(r=>{
    const product=String(get(r,['produit','product','nom','article','vetement','vêtement'])).trim();
    const qty=n(get(r,['quantite','quantité','qty','quantity','stock','stock_actuel']));
    const date=String(get(r,['date','date_vente','date_achat'])||dateNow()).trim();
    const brand=String(get(r,['marque','brand'])).trim();
    const size=String(get(r,['taille','size'])).trim();
    const color=String(get(r,['couleur','color'])).trim();
    const buyPrice=n(get(r,['cout_achat','coût_achat','cout_unitaire','prix_achat','buy','cost']));
    const sellPrice=n(get(r,['prix_vente','sale_price','price','prix']));
    const fees=n(get(r,['frais','fees','frais_vente']));
    const supplier=String(get(r,['fournisseur','supplier'])).trim();
    return {product,qty,date,brand,size,color,buyPrice,sellPrice,fees,supplier};
   }).filter(x=>x.product&&x.qty>0);
   if(!valid.length)throw Error('Aucune ligne valide. Vérifie les colonnes produit/nom et quantite.');
   const label=type==='sales'?'ventes':type==='purchases'?'achats':'articles de stock';
   if(type==='sales'){
    const needed={};
    valid.forEach(x=>{const key=[x.product.toLowerCase(),x.size.toLowerCase(),x.color.toLowerCase()].join('|');needed[key]=(needed[key]||0)+x.qty;});
    const shortage=Object.entries(needed).find(([key,qty])=>{const [name,size,color]=key.split('|');const p=db.products.find(item=>String(item.name).trim().toLowerCase()===name&&String(item.size||'').toLowerCase()===size&&String(item.color||'').toLowerCase()===color);return !p||p.qty<qty;});
    if(shortage){Alert.alert('Stock insuffisant','Les ventes importées dépassent le stock disponible pour au moins un article. Importe d’abord le stock ou les achats correspondants.');return;}
   }
   const confirmImport=()=>setDb(current=>{
    const next={...current,products:[...current.products],sales:[...current.sales],purchases:[...current.purchases],expenses:[...current.expenses]};
    valid.forEach(x=>{
     let product=next.products.find(p=>String(p.name).trim().toLowerCase()===x.product.toLowerCase()&&String(p.size||'').toLowerCase()===x.size.toLowerCase()&&String(p.color||'').toLowerCase()===x.color.toLowerCase());
     if(!product){product={id:id(),name:x.product,brand:x.brand,size:x.size,color:x.color,category:'Autre',season:season(x.date),qty:0,buy:x.buyPrice,sell:x.sellPrice,supplier:x.supplier};next.products.push(product);}
     if(type==='products'){
      product.qty+=x.qty;
      if(x.buyPrice>0)product.buy=x.buyPrice;
      if(x.sellPrice>0)product.sell=x.sellPrice;
      if(x.brand)product.brand=x.brand;
      if(x.supplier)product.supplier=x.supplier;
     }else if(type==='purchases'){
      product.qty+=x.qty;
      if(x.buyPrice>0)product.buy=x.buyPrice;
      next.purchases.unshift({id:id(),date:x.date,productId:product.id,product:product.name,brand:product.brand,size:product.size,color:product.color,qty:x.qty,cost:x.buyPrice||product.buy||0,supplier:x.supplier,total:x.qty*(x.buyPrice||product.buy||0)});
     }else{
      product.qty-=x.qty;
      next.sales.unshift({id:id(),date:x.date,productId:product.id,product:product.name,brand:product.brand,size:product.size,color:product.color,qty:x.qty,price:x.sellPrice,cost:x.buyPrice||product.buy||0,fees:x.fees});
     }
    });
    return next;
   });
   Alert.alert(`${valid.length} ligne(s) détectée(s)`,`Le fichier a été reconnu comme ${label}. Confirmer l’importation ?`,[
    {text:'Annuler',style:'cancel'},
    {text:'Importer',onPress:confirmImport}
   ]);
  }catch(e){Alert.alert('Import impossible',String(e.message||e));}
 };
 const Field=({label,value,onChange,keyboard='default',placeholder})=><View style={s.field}><Text style={s.label}>{label}</Text><TextInput style={s.input} value={String(value??'')} onChangeText={onChange} keyboardType={keyboard} placeholder={placeholder||label} placeholderTextColor="#8C7A4A"/></View>;
 const Btn=({title,onPress,secondary=false})=><TouchableOpacity style={[s.btn,secondary&&s.btn2]} onPress={onPress}><Text style={s.btnText}>{title}</Text></TouchableOpacity>;
 const Card=({label,value,sub})=><View style={s.card}><Text style={s.muted}>{label}</Text><Text style={s.metric}>{value}</Text>{sub?<Text style={s.good}>{sub}</Text>:null}</View>;
 const Row=({title,detail,amount})=><View style={s.row}><View style={{flex:1}}><Text style={s.rowTitle}>{title}</Text><Text style={s.muted}>{detail}</Text></View>{amount!==undefined?<Text style={s.amount}>{eur(amount)}</Text>:null}</View>;
 const Section=({title,children})=><View style={s.section}><Text style={s.sectionTitle}>{title}</Text>{children}</View>;
 const SelectProduct=({value,onChange})=><View style={s.field}><Text style={s.label}>Vêtement / variante</Text><ScrollView horizontal>{products.map(p=><TouchableOpacity key={p.id} onPress={()=>onChange(p.id)} style={[s.chip,value===p.id&&s.active]}><Text style={s.chipText}>{p.name} · {p.size} · {p.color} ({p.qty})</Text></TouchableOpacity>)}</ScrollView></View>;
 if(!loaded)return <SafeAreaView style={s.root}><Text style={s.title}>Chargement…</Text></SafeAreaView>;
 return <SafeAreaView style={s.root}><StatusBar barStyle="light-content"/><View style={s.header}><View><Text style={s.brand}>GESTION PRO</Text><Text style={s.muted}>ACHAT · REVENTE VÊTEMENTS</Text></View><View style={s.online}><View style={s.dot}/><Text style={s.muted}>Données locales</Text></View></View>
 <ScrollView contentContainerStyle={s.content}>
 {tab==='Accueil'&&<><Text style={s.title}>Tableau de bord</Text><View style={s.grid}><Card label="Chiffre d'affaires" value={eur(revenue)}/><Card label="Bénéfice brut" value={eur(gross)} sub="Ventes - coût d'achat"/><Card label="Bénéfice estimé net" value={eur(net)} sub="Après frais saisis"/><Card label="Valeur du stock" value={eur(inventory)}/></View><Section title="Activité"><Row title="Ventes enregistrées" detail={`${db.sales.length} transaction(s)`}/><Row title="Achats enregistrés" detail={`${db.purchases.length} transaction(s)`}/><Row title="Articles / variantes" detail={`${products.length} référence(s)`}/><Row title="Frais supplémentaires" detail={`${db.expenses.length} frais saisi(s)`} amount={expenses+saleFees}/></Section><Section title="Chiffre d'affaires par mois">{monthStats.length?monthStats.map(([k,v])=><Row key={k} title={k} detail="Ventes" amount={v}/>):<Text style={s.muted}>Aucune vente enregistrée.</Text>}</Section><Section title="Collections saisonnières">{seasonStats.length?seasonStats.map(([k,v])=><Row key={k} title={k} detail="Chiffre d'affaires" amount={v}/>):<Text style={s.muted}>Les saisons apparaîtront après les ventes.</Text>}</Section></>}
 {tab==='Stock'&&<><Text style={s.title}>Stock vêtements</Text><Section title="Créer une fiche vêtement"><Field label="Nom du vêtement" value={f.name} onChange={v=>upd('name',v)}/><Field label="Marque" value={f.brand} onChange={v=>upd('brand',v)}/><Field label="Catégorie (haut, pantalon…)" value={f.category} onChange={v=>upd('category',v)}/><View style={s.two}><View style={{flex:1}}><Field label="Taille" value={f.size} onChange={v=>upd('size',v)} placeholder="XS, S, M, L, 38…"/></View><View style={{flex:1}}><Field label="Couleur" value={f.color} onChange={v=>upd('color',v)}/></View></View><Field label="Référence / SKU" value={f.ref} onChange={v=>upd('ref',v)}/><Field label="Saison" value={f.season} onChange={v=>upd('season',v)}/><Field label="Fournisseur" value={f.supplier} onChange={v=>upd('supplier',v)}/><Field label="Quantité initiale" value={f.qty} onChange={v=>upd('qty',v)} keyboard="numeric"/><View style={s.two}><View style={{flex:1}}><Field label="Prix d'achat (€)" value={f.buy} onChange={v=>upd('buy',v)} keyboard="decimal-pad"/></View><View style={{flex:1}}><Field label="Prix de vente (€)" value={f.sell} onChange={v=>upd('sell',v)} keyboard="decimal-pad"/></View></View><Btn title="Ajouter au stock" onPress={addProduct}/></Section><Section title="Inventaire">{products.length?products.map(p=><Row key={p.id} title={`${p.name} ${p.brand?`· ${p.brand}`:''}`} detail={`${p.category} · Taille ${p.size} · ${p.color} · ${p.qty} unité(s) · ${p.season}`} amount={p.qty*p.buy}/>):<Text style={s.muted}>Ajoute ton premier vêtement.</Text>}</Section></>}
 {tab==='Ventes'&&<><Text style={s.title}>Ventes</Text><Section title="Enregistrer une vente"><SelectProduct value={sale.productId} onChange={v=>setSale(x=>({...x,productId:v,price:String(products.find(p=>p.id===v)?.sell??'')}))}/><Field label="Quantité vendue" value={sale.qty} onChange={v=>setField(sale,setSale,'qty',v)} keyboard="numeric"/><Field label="Prix de vente unitaire (€)" value={sale.price} onChange={v=>setField(sale,setSale,'price',v)} keyboard="decimal-pad"/><Field label="Frais de vente / plateforme (€)" value={sale.fees} onChange={v=>setField(sale,setSale,'fees',v)} keyboard="decimal-pad"/><Btn title="Valider la vente et déduire le stock" onPress={addSale}/></Section><Section title="Historique des ventes">{db.sales.length?db.sales.map(x=><Row key={x.id} title={`${x.product} ${x.brand||''}`} detail={`${x.date} · ${x.qty} × ${eur(x.price)} · taille ${x.size||'—'} ${x.color||''}`} amount={x.qty*x.price}/>):<Text style={s.muted}>Aucune vente pour le moment.</Text>}</Section></>}
 {tab==='Achats'&&<><Text style={s.title}>Achats fournisseurs</Text><Section title="Enregistrer un réassort"><SelectProduct value={buy.productId} onChange={v=>setBuy(x=>({...x,productId:v,cost:String(products.find(p=>p.id===v)?.buy??'')}))}/><Field label="Quantité achetée" value={buy.qty} onChange={v=>setField(buy,setBuy,'qty',v)} keyboard="numeric"/><Field label="Coût d'achat unitaire (€)" value={buy.cost} onChange={v=>setField(buy,setBuy,'cost',v)} keyboard="decimal-pad"/><Field label="Fournisseur" value={buy.supplier} onChange={v=>setField(buy,setBuy,'supplier',v)}/><Btn title="Enregistrer l'achat et augmenter le stock" onPress={addPurchase}/></Section><Section title="Historique des achats">{db.purchases.length?db.purchases.map(x=><Row key={x.id} title={`${x.product} ${x.brand||''}`} detail={`${x.date} · ${x.qty} unité(s) · ${x.supplier||'Fournisseur non précisé'}`} amount={x.total}/>):<Text style={s.muted}>Aucun achat enregistré.</Text>}</Section></>}
 {tab==='Analyse'&&<><Text style={s.title}>Analyses & saisons</Text><Section title="Ventes par mois">{monthStats.length?monthStats.map(([k,v])=><Row key={k} title={k} detail="Chiffre d'affaires" amount={v}/>):<Text style={s.muted}>Pas encore de données.</Text>}</Section><Section title="Collections">{['Printemps-été','Automne-hiver'].map(k=><Row key={k} title={k} detail="Ventes enregistrées" amount={db.sales.filter(x=>season(x.date)===k).reduce((a,x)=>a+x.qty*x.price,0)}/>)}</Section><Section title="Frais supplémentaires"><Field label="Libellé (transport, emballage…)" value={expense.label} onChange={v=>setExpense(x=>({...x,label:v}))}/><Field label="Montant (€)" value={expense.amount} onChange={v=>setExpense(x=>({...x,amount:v}))} keyboard="decimal-pad"/><Btn title="Ajouter un frais" onPress={addExpense}/>{db.expenses.map(x=><Row key={x.id} title={x.label} detail={x.date} amount={x.amount}/>)}</Section><Section title="Synthèse"><Row title="Chiffre d'affaires" amount={revenue}/><Row title="Coût des articles vendus" amount={cogs}/><Row title="Marge brute" amount={gross}/><Row title="Frais de vente" amount={saleFees}/><Row title="Autres frais" amount={expenses}/><Row title="Résultat estimé" amount={net}/></Section></>}
 {tab==='Données'&&<><Text style={s.title}>Import & export</Text><Section title="Importer"><Text style={s.muted}>CSV : importe des ventes avec les colonnes date, produit, marque, taille, couleur, quantite, prix_vente, cout_achat. JSON : restaure une sauvegarde complète.</Text><Btn title="Sélectionner un fichier" onPress={importData}/></Section><Section title="Exporter"><Btn title="Sauvegarde complète JSON" onPress={exportJSON}/><Btn title="Exporter les ventes CSV" secondary onPress={()=>exportCSV('ventes')}/><Btn title="Exporter les achats CSV" secondary onPress={()=>exportCSV('achats')}/></Section><Section title="Sauvegarde locale"><Text style={s.muted}>Les données sont enregistrées automatiquement sur cet appareil. Exporte régulièrement une sauvegarde JSON et conserve-la en lieu sûr.</Text></Section><Section title="Synchronisation cloud"><Text style={s.muted}>Le projet comprend le schéma sécurisé Supabase. La synchronisation réelle nécessite la création de ton projet cloud, la configuration des clés publiques et l'ajout d'une connexion utilisateur avant activation.</Text></Section><Section title="Réinitialisation"><Btn title="Effacer toutes les données locales" secondary onPress={()=>Alert.alert('Confirmer ?', 'Cette action efface les données de cet appareil.',[{text:'Annuler',style:'cancel'},{text:'Effacer',style:'destructive',onPress:()=>setDb(blank)}])}/></Section></>}
 </ScrollView><View style={s.nav}>{['Accueil','Ventes','Stock','Achats','Analyse','Données'].map((t,i)=><TouchableOpacity key={t} onPress={()=>setTab(t)} style={s.navItem}><Text style={[s.navIcon,tab===t&&s.navSel]}>{['⌂','↗','▦','＋','◷','⇧'][i]}</Text><Text style={[s.navLabel,tab===t&&s.navSel]}>{t}</Text></TouchableOpacity>)}</View></SafeAreaView>;
}
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:'#090909'},accountText:{color:'#F3E7C0',fontSize:12,marginVertical:8},header:{paddingHorizontal:18,paddingTop:10,paddingBottom:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderBottomWidth:1,borderColor:'#3A301B'},brand:{color:'#D4AF37',fontSize:13,fontWeight:'900',letterSpacing:2},muted:{color:'#B8A77A',fontSize:11},online:{flexDirection:'row',alignItems:'center',gap:6},dot:{width:7,height:7,borderRadius:5,backgroundColor:'#D4AF37'},content:{padding:16,paddingBottom:24},title:{color:'#F8FAFC',fontSize:25,fontWeight:'800',marginBottom:16},grid:{flexDirection:'row',flexWrap:'wrap',gap:9,marginBottom:14},card:{width:'48%',flexGrow:1,backgroundColor:'#171717',borderRadius:14,padding:13,minHeight:96,justifyContent:'space-between'},metric:{color:'#F8FAFC',fontSize:19,fontWeight:'800',marginTop:8},good:{color:'#D4AF37',fontSize:10,marginTop:4},section:{backgroundColor:'#171717',padding:14,borderRadius:14,marginBottom:12},sectionTitle:{color:'#F3E7C0',fontSize:14,fontWeight:'800',marginBottom:11},row:{flexDirection:'row',alignItems:'center',paddingVertical:10,borderTopWidth:1,borderColor:'#302817'},rowTitle:{color:'#F1F5F9',fontSize:12,fontWeight:'700',marginBottom:4},amount:{color:'#D4AF37',fontSize:12,fontWeight:'800',marginLeft:8},field:{marginBottom:11,flex:1},label:{color:'#C9B77D',fontSize:11,marginBottom:5},input:{backgroundColor:'#0D0D0D',borderWidth:1,borderColor:'#514321',borderRadius:9,color:'#F8FAFC',paddingHorizontal:11,paddingVertical:10,fontSize:13},two:{flexDirection:'row',gap:10},btn:{backgroundColor:'#B88A20',padding:13,borderRadius:10,alignItems:'center',marginTop:6},btn2:{backgroundColor:'#302817'},btnText:{color:'#FFF',fontWeight:'800',fontSize:12},chip:{paddingHorizontal:11,paddingVertical:9,backgroundColor:'#0D0D0D',borderRadius:18,marginRight:7,borderWidth:1,borderColor:'#302817',marginBottom:5},active:{backgroundColor:'#4A3A13',borderColor:'#D4AF37'},chipText:{color:'#F3E7C0',fontSize:11},nav:{flexDirection:'row',backgroundColor:'#111111',borderTopWidth:1,borderColor:'#3A301B',paddingTop:8,paddingBottom:30,justifyContent:'space-around'},navItem:{alignItems:'center',flex:1},navIcon:{color:'#A89050',fontSize:18},navLabel:{color:'#A89050',fontSize:9,marginTop:3},navSel:{color:'#D4AF37',fontWeight:'900'}
});
