// Fictional Moodle pages for the public, opt-in demo. No transport or cookies.
// The same HTML parser and download pipeline process these bundled responses.
export const sampleSite='https://campus.example.invalid/';
const courses=[
  {id:'41',name:'CS 201 - Data Structures',lecture:'Stacks and queues',extra:'Stack practice'},
  {id:'62',name:'EE 210 - Digital Logic',lecture:'Logic gates',extra:'Truth tables'}
];
const materials=[
  {course:'41',id:'101',title:'Lecture 1 - Stacks and queues',lines:[
    'A stack removes the most recent item first. A queue removes the oldest.',
    'Try inserting 4, 9 and 2, then removing one value from each structure.',
    'A stack returns 2. A queue returns 4.'
  ]},
  {course:'41',id:'102',title:'Assignment 1 - Queue simulator',kind:'assign'},
  {course:'62',id:'201',title:'Lecture 1 - Logic gates',lines:[
    'AND is true when both inputs are true. OR needs at least one true input.',
    'For A = 1 and B = 0, compare the two outputs.',
    'A AND B = 0. A OR B = 1.'
  ]},
  {course:'62',id:'202',title:'Lab 1 - Switch circuits',lines:[
    'Sketch two switches in series, then draw them in parallel.',
    'Label the input switches A and B. The lamp represents the output.',
    'List all four input combinations and mark when each lamp turns on.'
  ]},
  ...courses.map(c=>({course:c.id,id:'9'+c.id,title:'Quiz 1 - '+c.extra,additional:true,
    lines:c.id==='41'?['Start with an empty stack. Push 8, then 3. Pop twice.','Which value leaves the stack first? Why?']:
      ['Construct a truth table for A XOR B.','How many of the four possible inputs produce an output of 1?']}))
];

// A tiny, self-contained, single-page handout. All input strings below are
// ASCII literals, so byte offsets and character offsets agree.
function handout(title,lines){
  const text=(x,y,size,s)=>'BT /F1 '+size+' Tf '+x+' '+y+' Td ('+s+') Tj ET\n';
  let stream='0.13 0.17 0.22 rg\n'+text(48,735,11,'COURSEDROP     /     DEMO COURSE');
  stream+=text(48,673,23,title)+'0.21 0.27 0.34 rg\n';
  lines.forEach((line,i)=>{stream+=text(48,610-i*26,12,line);});
  stream+=text(48,48,10,'Sample handout for offline practice.');
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
  let pdf='%PDF-1.4\n',offsets='0000000000 65535 f \n';
  objects.forEach((obj,i)=>{
    offsets+=String(pdf.length).padStart(10,'0')+' 00000 n \n';
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  });
  return pdf+'xref\n0 6\n'+offsets+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n';
}
const attachment='pluginfile.php/102/mod_assign/introattachment/0/Queue-worksheet.txt';
export async function sampleResponse(url,sample){
  if(!url.startsWith(sampleSite))throw Error('Unknown sample address.');
  const u=new URL(url),id=u.searchParams.get('id'),path=u.pathname.slice(1);
  const respond=(data,type='text/html',filename='')=>{
    const result=new Response(data,{headers:{'content-type':type,'date':new Date().toUTCString(),
      ...(filename?{'content-disposition':'attachment; filename="'+filename+'"','etag':'"demo-'+filename+'"'}:{})}});
    return {url,headers:result.headers,body:result.body,text:()=>result.text()};
  };
  if(sample.expired)return respond('<body class="notloggedin"><p>Demo session ended</p></body>');
  const active=materials.filter(m=>!m.additional || sample.addedTo===m.course);
  if(path==='my/'){
    return respond('<a href="/login/logout.php">Log out</a><div class="usermenu"><a href="/user/profile.php?id=42">Demo</a></div>'+
      '<div class="block_myoverview">'+courses.map(c=>'<a href="/course/view.php?id='+c.id+'">'+c.name+'</a>').join('')+'</div>');
  }
  if(path==='course/view.php' && courses.some(c=>c.id===id)){
    return respond('<main>'+active.filter(m=>m.course===id).map(m=>'<a href="/mod/'+(m.kind||'resource')+'/view.php?id='+m.id+'">'+m.title+'</a>').join('')+'</main>');
  }
  if(path==='mod/assign/view.php' && id==='102'){
    return respond('<main><div id="intro">Trace the queue after each operation. Explain which customer is served first. <a href="/'+attachment+'">Queue worksheet</a></div></main>');
  }
  if(path===attachment)return respond('CourseDrop demo worksheet\r\n\r\nAdd A, add B, serve one customer, add C.\r\nList the remaining queue in order.\r\n','text/plain','Queue-worksheet.txt');
  const item=active.find(m=>m.id===id && m.lines);
  if(path==='mod/resource/view.php' && item)return respond(handout(item.title,item.lines),'application/pdf',item.title+'.pdf');
  throw Error('This sample resource is unavailable.');
}
