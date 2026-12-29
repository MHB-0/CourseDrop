import {CATEGORIES,courseFolders} from './common.js';
import {defaultLayout,defaultStructure,layoutFor,allDestinations,customFolder,cleanPath,normalizeStructure} from './structure.js';

const $=s=>document.querySelector(s);
const copy=value=>structuredClone(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sample={id:'',folder:'Course name'};
function tree(node,layout,course,icon) {
  const levels=new Map();
  for(const parts of allDestinations({base:layout},course)){
    let branch=levels;
    for(const part of parts){
      const id=part.normalize('NFC').toLowerCase();
      if(!branch.has(id))branch.set(id,{title:part,children:new Map()});
      branch=branch.get(id).children;
    }
  }
  const build=items=>{
    const list=document.createElement('div');
    list.className='tree-level';
    list.setAttribute('role','list');
    for(const {title,children} of items.values()){
      const li=document.createElement('div'),line=document.createElement('div');
      li.className='tree-item';li.setAttribute('role','listitem');line.className='tree-line';
      const name=document.createElement('span');
      name.textContent=title;
      line.append(icon(children.size?'folder':'smallfolder'),name);
      li.append(line);
      if(children.size)li.append(build(children));
      list.append(li);
    }
    return list;
  };
  node.replaceChildren(build(levels));
}
export function structureEditor(icon,changed,browserOnly) {
  const dialog=$('#structureEditor'),scope=$('#layoutScope'),mode=$('#layoutOrder');
  const inputs=[],err=$('#layoutError'),apply=$('#applyStructure');
  const list=$('#customList'),add=$('#addFolder');
  let current=defaultStructure(),edited=null,working=null,courses=[],selected='',scopeId='',dirty=false;
  const pick=id=>courses.find(c=>c.id===id) || courses.find(c=>c.selected) || courses[0] || sample;
  const preview=id=>{
    const course=pick(id);
    tree($('#settingsTree'),layoutFor(current,course.id),course,icon);
    $('#layoutHint').textContent=dirty?'Apply these changes with the save button below. Existing files stay in place.':'Changes apply to future saves only.';
    $('#editStructure').textContent=dirty?'Edit • Unsaved':'Edit';
  };
  const expand=show=>{
    $('#toggleTree').setAttribute('aria-expanded',String(show));
    $('#folderTree').hidden=!show;
  };
  function addRow(value={path:'',keywords:''}){
    const row=document.createElement('div');
    row.className='custom-row';
    const input=(kind,placeholder)=>{
      const field=document.createElement('input');
      field.type='text';field.autocomplete='off';field.spellcheck=false;
      field.className='custom-'+kind;field.placeholder=placeholder;field.value=value[kind];
      field.setAttribute('aria-describedby','customHelp');
      field.oninput=validate;
      row.append(field);
      return field;
    };
    const path=input('path','Quizzes');
    input('keywords','e.g. quiz, quizzes');
    const remove=document.createElement('button');
    remove.type='button';remove.className='remove-custom';
    remove.textContent='×';
    remove.onclick=()=>{
      const focus=row.nextElementSibling?.firstElementChild || row.previousElementSibling?.firstElementChild || add;
      row.remove();validate();focus.focus();
    };
    row.append(remove);list.append(row);
    return path;
  }
  add.onclick=()=>{
    const input=addRow();
    validate();input.focus();
  };
  function validate(){
    let issue='',paths=[];
    const extra=[],seen=new Set();
    $('#customHead').hidden=$('#customHelp').hidden=!list.childElementCount;
    $('#customHelp').textContent='Match file names, activity titles or sections. Separate keywords with commas. The first match wins. '+
      (browserOnly()?'In Firefox downloads mode, folders appear with the first matching file.':'Leave keywords blank to create an empty folder.');
    for(const [i,row] of [...list.children].entries()){
      const [path,keywords,remove]=row.children;
      path.setAttribute('aria-label','Custom folder '+(i+1)+' path');
      keywords.setAttribute('aria-label','Keywords for '+(path.value.trim() || 'folder '+(i+1)));
      remove.title='Remove '+(path.value.trim() || 'folder '+(i+1))+' from layout';
      remove.setAttribute('aria-label',remove.title);
      path.removeAttribute('aria-invalid');keywords.removeAttribute('aria-invalid');
      try{
        const entry=customFolder({path:path.value,keywords:keywords.value});
        if(seen.has(entry.path.toLowerCase()))throw Error('This folder is already listed.');
        seen.add(entry.path.toLowerCase());extra.push(entry);
      }catch(e){
        const invalid=/keyword/i.test(e.message)?keywords:path;
        if(path.value.trim() || keywords.value.trim())invalid.setAttribute('aria-invalid','true');
        if(!issue)issue=e.message;
      }
    }
    for(const [i,input] of inputs.entries()){
      input.removeAttribute('aria-invalid');
      try{paths.push(cleanPath(input.value));}
      catch(e){
        if(mode.value==='flat'){paths.push(layoutFor(working,scopeId).paths[i]);continue;}
        input.setAttribute('aria-invalid','true');
        if(!issue)issue=CATEGORIES[i]+' · '+e.message;
      }
    }
    if(!issue){
      const rule={order:mode.value,paths,extra};
      if(scopeId){
        if(!same(rule,working.base) || Object.hasOwn(working.overrides,scopeId))working.overrides[scopeId]=rule;
      }else working.base=rule;
      const course=scopeId?pick(scopeId):courses.find(c=>c.selected&&!working.overrides[c.id]) || pick('');
      tree($('#layoutTree'),rule,course,icon);
      const count=Object.keys(working.overrides).length;
      $('#scopeHelp').textContent=scopeId ?
        (working.overrides[scopeId]?'Custom layout for this course.':'Using the default layout. Edit a path or change the order to customize this course.') :
        (count?count+(count===1?' course has its own layout.':' courses have their own layouts.'):'These settings also apply to new courses.');
    }
    err.textContent=issue;
    err.hidden=!issue || (issue==='Enter a name for the new folder.' && !list.querySelector('[aria-invalid]'));
    apply.disabled=!!issue;
    return !issue;
  }
  function showMode(){
    $('#pathControls').hidden=mode.value==='flat';
    $('#flatHelp').hidden=mode.value!=='flat';
    for(const input of inputs)input.placeholder='Course folder';
    validate();
  }
  function populate(){
    const rule=layoutFor(working,scopeId);
    mode.value=rule.order;
    list.replaceChildren();
    for(const entry of rule.extra || [])addRow(entry);
    for(const [i,input] of inputs.entries())input.value=rule.paths[i];
    $('#resetStructure').textContent=scopeId?'Use default layout':'Restore defaults';
    showMode();
  }
  for(const [i,name] of CATEGORIES.entries()){
    const row=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input');
    text.textContent=name;
    input.type='text';input.autocomplete='off';input.spellcheck=false;
    input.id='folderPath'+i;
    input.setAttribute('aria-label','Folder path for '+name);
    input.setAttribute('aria-describedby','routeHelp');
    input.oninput=validate;
    inputs.push(input);row.append(text,input);$('#layoutPaths').append(row);
  }
  scope.onchange=()=>{
    if(!validate()){scope.value=scopeId;return;}
    scopeId=scope.value;populate();
  };
  mode.onchange=showMode;
  $('#toggleTree').onclick=()=>expand($('#folderTree').hidden);
  $('#editStructure').onclick=()=>{
    working=copy(current);
    scopeId=courses.some(c=>c.id===selected)?selected:'';
    scope.replaceChildren(new Option('Default for all courses',''),...courses.map(c=>new Option(c.name,c.id)));
    scope.value=scopeId;
    populate();
    dialog.showModal();
  };
  $('#cancelStructure').onclick=()=>dialog.close();
  $('#quickAddFolder').onclick=()=>{
    $('#editStructure').click();
    if(dialog.open)add.click();
  };
  $('#resetStructure').onclick=()=>{
    if(scopeId)delete working.overrides[scopeId];
    else working.base=defaultLayout();
    populate();
  };
  apply.onclick=()=>{
    if(!validate())return;
    try{current=normalizeStructure(working,courses);}
    catch(e){err.hidden=false;err.textContent=e.message;return;}
    dirty=!same(current,edited);
    selected=scopeId;
    expand(true);dialog.close();changed();
  };
  return {
    reset(value){
      current=copy(value || defaultStructure());
      for(const rule of [current.base,...Object.values(current.overrides)])rule.extra??=[];
      edited=copy(current);selected='';dirty=false;
    },
    preview(draft,running){
      courses=courseFolders(draft);
      $('#quickAddFolder').disabled=$('#editStructure').disabled=!!running;
      preview(selected);
    },
    value:()=>copy(current),
    dirty:()=>dirty
  };
}
