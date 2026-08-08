const DEFAULT_MENTORS={
"TTS2125":"Dr. S. Alex David","TTS3792":"Dr. B. Prabhu Shankar",
"TTS3794":"Dr. R. Madonna Arieth","TTS3708":"Dr. P. P. Devi",
"TTS3789":"Dr. M. Misba","TTS3769":"Dr. Peer Mohamed Appa M. A. Y.",
"TTS3829":"Dr. B. Sakthi Karthi Durai","TTS3709":"Dr. M. S. Saranya",
"TTS3697":"Dr. Jayanthi"
};
let mentorMap=JSON.parse(localStorage.getItem("mentorMap")||"null")||DEFAULT_MENTORS;
let rows=[], dateCols=[], headers=[], currentReport=[];

const $=id=>document.getElementById(id);
function parseCSV(text){
  const start=text.indexOf("S.No,");
  if(start>=0) text=text.slice(start);
  const out=[]; let row=[], field="", q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i], n=text[i+1];
    if(c=='"'){
      if(q&&n=='"'){field+='"';i++;} else q=!q;
    }else if(c==','&&!q){row.push(field);field="";}
    else if((c=='\n'||c=='\r')&&!q){
      if(c=='\r'&&n=='\n')i++;
      row.push(field);field="";
      if(row.some(x=>x.trim()!==""))out.push(row);
      row=[];
    }else field+=c;
  }
  if(field||row.length){row.push(field);out.push(row)}
  return out;
}
function loadData(text){
  const matrix=parseCSV(text);
  if(matrix.length<2) throw new Error("No attendance rows found.");
  headers=matrix[0].map(x=>x.trim());
  dateCols=headers.filter(h=>/^\d{2}\/\d{2}\/\d{4}/.test(h));
  rows=matrix.slice(1).map(r=>{
    const o={}; headers.forEach((h,i)=>o[h]=(r[i]||"").trim()); return o;
  }).filter(o=>o["VTU Number"]);
  fillSelectors();
  $("fileStatus").textContent=`Loaded ${rows.length} students and ${dateCols.length} attendance dates.`;
}
function fillSelectors(){
  ["singleDate","startDate","endDate"].forEach(id=>{
    $(id).innerHTML=dateCols.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join("");
  });
  if(dateCols.length)$("endDate").value=dateCols[dateCols.length-1];
  const batches=[...new Set(rows.map(r=>r.Batch).filter(Boolean))].sort();
  $("batchFilter").innerHTML='<option value="">All batches</option>'+batches.map(b=>`<option>${esc(b)}</option>`).join("");
}
function scheduledTokens(value){return String(value||"").trim().split(/\s+/).filter(t=>t&&t!=="N")}
function fullDay(value){const t=scheduledTokens(value);return t.length>0&&t.every(x=>x==="A")}
function halfDay(value){
  const t=scheduledTokens(value); if(t.length<2||t.every(x=>x==="A"))return "";
  const cut=Math.ceil(t.length/2), am=t.slice(0,cut), pm=t.slice(cut);
  const amAbsent=am.length&&am.every(x=>x==="A"), pmAbsent=pm.length&&pm.every(x=>x==="A");
  if(amAbsent&&pmAbsent)return "Full day";
  if(amAbsent)return "Morning half";
  if(pmAbsent)return "Afternoon half";
  return "";
}
function esc(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[m]))}
function filteredRows(){const b=$("batchFilter").value;return b?rows.filter(r=>r.Batch===b):rows}
function mentorName(id){return mentorMap[id]||"Mentor name not mapped"}
function dateOnly(d){return d.split(" (")[0]}
function generate(){
  const type=$("reportType").value, data=filteredRows(); currentReport=[];
  let title="";
  if(type==="full"){
    const d=$("singleDate").value; title=`Full-Day Absentees – ${d}`;
    currentReport=data.filter(r=>fullDay(r[d])).map(r=>({...r,Finding:"Full day absent",Dates:dateOnly(d)}));
  }else if(type==="half"){
    const d=$("singleDate").value; title=`Half-Day Absentees – ${d}`;
    currentReport=data.map(r=>({...r,Finding:halfDay(r[d]),Dates:dateOnly(d)})).filter(r=>r.Finding);
  }else if(type==="continuous"){
    let a=dateCols.indexOf($("startDate").value), b=dateCols.indexOf($("endDate").value);
    if(a>b)[a,b]=[b,a]; const selected=dateCols.slice(a,b+1);
    title=`Continuous Full-Day Absentees – ${dateOnly(selected[0]||"")} to ${dateOnly(selected.at(-1)||"")}`;
    currentReport=data.filter(r=>selected.length&&selected.every(d=>fullDay(r[d])))
      .map(r=>({...r,Finding:`Absent continuously for ${selected.length} day(s)`,Dates:selected.map(dateOnly).join(", ")}));
  }else if(type==="weekly"){
    const endIdx=dateCols.indexOf($("singleDate").value);
    const startIdx=Math.max(0,endIdx-4);
    const selected=dateCols.slice(startIdx,endIdx+1);
    title=`Weekly 3-Day Continuous Absence Report – ${dateOnly(selected[0]||"")} to ${dateOnly(selected.at(-1)||"")}`;
    currentReport=data.map(r=>{
      const flags=selected.map(d=>fullDay(r[d]));
      let bestStart=-1,bestEnd=-1,curStart=-1;
      for(let i=0;i<=flags.length;i++){
        if(i<flags.length&&flags[i]){ if(curStart<0)curStart=i; }
        else if(curStart>=0){
          const runEnd=i-1, runLen=runEnd-curStart+1;
          if(runLen>=3 && (bestStart<0 || runLen>(bestEnd-bestStart+1))){bestStart=curStart;bestEnd=runEnd;}
          curStart=-1;
        }
      }
      if(bestStart<0)return null;
      const runDates=selected.slice(bestStart,bestEnd+1);
      const totalAbsent=flags.filter(Boolean).length;
      return {...r,Finding:`${runDates.length} consecutive full-day absences within last ${selected.length} dates`,Dates:runDates.map(dateOnly).join(" to "),WeeklyAbsentCount:totalAbsent,ReviewedDates:selected.map(dateOnly).join(", ")};
    }).filter(Boolean);
  }
  currentReport=currentReport.map(r=>({...r,MentorName:mentorName(r["Mentor ID"])}));
  render(title);
}
function render(title){
  const count=currentReport.length;
  const mentors=new Set(currentReport.map(r=>r["Mentor ID"])).size;
  $("metrics").innerHTML=`
    <div class="metric"><span>Students identified</span><b>${count}</b></div>
    <div class="metric"><span>Mentors involved</span><b>${mentors}</b></div>`;
  const cols=["S.No","VTU Number","Student Name","Batch","Finding","Mentor ID","MentorName"];
  const labels=["S.No.","VTU Number","Student Name","Batch","Absence Type","Mentor ID","Mentor Name"];
  $("previewTable").innerHTML="<thead><tr>"+labels.map(x=>`<th>${x}</th>`).join("")+"</tr></thead><tbody>"+
    currentReport.map((r,i)=>"<tr>"+cols.map(c=>`<td>${esc(c==="S.No"?i+1:r[c])}</td>`).join("")+"</tr>").join("")+"</tbody>";
  let text=`${title}\n\n`;
  if(!count) text+="Nil – no students identified under the selected criterion.";
  else{
    text+=currentReport.map((r,i)=>`${i+1}. ${r["VTU Number"]} – ${r["Student Name"]} – ${r.Batch} – ${r.Finding}${r.Dates?` – Continuous dates: ${r.Dates}`:""} – Mentor: ${r.MentorName} (${r["Mentor ID"]})`).join("\n");
    const grouped={};
    currentReport.forEach(r=>{const k=`${r.MentorName} (${r["Mentor ID"]})`; (grouped[k]??=[]).push(r)});
    text+="\n\nMENTOR-WISE LIST\n";
    Object.entries(grouped).forEach(([m,list])=>{
      text+=`\n${m} – ${list.length} student(s)\n`;
      text+=list.map((r,i)=>`${i+1}. ${r["VTU Number"]} – ${r["Student Name"]} – ${r.Finding}${r.Dates?` – ${r.Dates}`:""}`).join("\n")+"\n";
    });
  }
  $("reportText").value=text;
}
async function copyReport(){
  const t=$("reportText").value;if(!t)return alert("Generate a report first.");
  await navigator.clipboard.writeText(t); alert("Report copied.");
}
async function shareReport(){
  const t=$("reportText").value;if(!t)return alert("Generate a report first.");
  if(navigator.share) await navigator.share({title:"Attendance Report",text:t});
  else copyReport();
}
function renderMentors(){
  $("mentorList").innerHTML="";
  Object.entries(mentorMap).sort().forEach(([id,name])=>addMentorRow(id,name));
}
function addMentorRow(id="",name=""){
  const div=document.createElement("div");div.className="mentor-row";
  div.innerHTML=`<input class="mid" placeholder="Mentor ID" value="${esc(id)}"><input class="mname" placeholder="Mentor name" value="${esc(name)}"><button class="danger">Remove</button>`;
  div.querySelector("button").onclick=()=>div.remove();$("mentorList").appendChild(div);
}
function saveMentors(){
  const map={};
  document.querySelectorAll(".mentor-row").forEach(r=>{
    const id=r.querySelector(".mid").value.trim(), n=r.querySelector(".mname").value.trim();
    if(id)map[id]=n||"Mentor name not mapped";
  });
  mentorMap=map;localStorage.setItem("mentorMap",JSON.stringify(map));alert("Mentor mapping saved.");
}
$("fileInput").addEventListener("change",async e=>{
  try{loadData(await e.target.files[0].text());generate()}catch(err){$("fileStatus").textContent="Error: "+err.message}
});
$("reportType").addEventListener("change",()=>{
  const t=$("reportType").value, c=t==="continuous", w=t==="weekly";
  $("singleDate").parentElement.style.display=c?"none":"block";
  $("singleDateLabel").textContent=w?"Week ending / latest attendance date":"Date";
  $("startWrap").style.display=c?"block":"none";$("endWrap").style.display=c?"block":"none";
});
$("generateBtn").onclick=generate;$("copyBtn").onclick=copyReport;$("shareBtn").onclick=shareReport;
$("addMentor").onclick=()=>addMentorRow();$("saveMentors").onclick=saveMentors;
renderMentors();
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js");
