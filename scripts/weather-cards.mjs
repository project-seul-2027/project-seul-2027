/** Reference coordinates from the 13 weather cards. Text y is the baseline.
 * Positions follow the available axes, glyphs and icons scale uniformly. */
export function weatherCards(){
 const cards={};
 function card(id,w,h,title,tabs,temp,desc,scene,sky,forecast,divider){
  const items=[];
  function text(key,x,y,size,width,align='left',weight=700,color='#fafafa'){
   items.push({key,x,y,size,width,align,weight,color});
  }
  function line(x,y,endX,endY){items.push({key:'line',x,y,endX,endY});}
  function icon(key,x,y,size){items.push({key,x,y,size});}
  text('title',...title,tabs[1]>30?w-title[0]*2:tabs[0]-title[0]-4);
  const [tx,ty,tw,th]=tabs;
  for(let i=0;i<2;i++)text(i?'beijing':'seoul',tx+tw*(i?.75:.25),ty+th*.68,th*.51,tw*.43,'center');
  text('now',...temp);
  const [x,y,size,width]=desc;
  const strip=forecast?.[0]==='right';
  text('first',x,y,size,width);
  if(!strip)text('second',x,y+size*1.04,size,width);
  text('range',x,y+size*(strip?1.32:2.24),size*.86,width,'left',440,'#a8ccef');
  if(divider)line(divider[0],divider[1],divider[0],divider[2]);
  if(scene)items.push({key:'landscape',x:scene[0],y:scene[1],width:scene[2],height:scene[3]});
  icon('sky',...sky);
  if(forecast){
   const [mode,start,pad]=forecast;
   const right=mode==='right',vertical=mode==='rows',stack=right||mode==='stack';
   if(right)line(start,h*.35,start,h*.87);
   else line(pad,start,w-pad,start);
   const top=right?0:start, area=h-top, col=(right?w-start:w-pad*2)/3;
   for(let i=0;i<3;i++){
    if(vertical){
     const cy=top+area*(.24+i*.28);
     text('time'+i,pad,cy+w*.031,w*.09,w*.34,'left',500);
     icon('icon'+i,w*.55,cy,Math.min(w*.17,area*.275));
     text('temp'+i,w-pad,cy+w*.034,w*.105,w*.295,'right');
    }else{
     const left=(right?start:pad)+col*i,mid=left+col*.5;
     if(i)line(left,top+area*.18,left,top+area*.82);
     text('time'+i,mid,top+area*(right?.34:.30),Math.min(col*.25,area*(stack?.16:.23)),col*.91,'center',550);
     icon('icon'+i,stack?mid:mid-col*.17,top+area*(right?.54:stack?.49:.67),Math.min(col*.51,area*(stack?.30:.46)));
     text('temp'+i,stack?mid:mid+col*.16,top+area*(right?.84:stack?.83:.79),Math.min(col*.31,area*(stack?.225:.31)),col*(stack?.92:.57),'center');
    }
   }
  }
  cards[id]={w,h,tabs,strip,items};
 }
 card('2:1',343,120,[17,32,24],[128,13,135,25],[16,92,52,60],[96,65,15,111],[201,39,133,72],[305,52,43],null,[81,55,92]);
 card('3:1',394,86,[17,26,21],[102,8,121,23],[17,68,36,43],[78,52,11,122],null,[222,55,30],['right',247,0],[65,43,70]);
 card('4:1',425,80,[19,25,20],[102,8,120,22],[19,65,35,43],[81,49,11,129],null,[237,50,33],['right',267,0],[68,40,66]);
 card('5:1',580,116,[16,65,21],[90,43,112,28],[212,69,32,42],[270,54,13,115],null,[404,59,32],['right',426,0],[260,42,76]);
 card('1:1',333,340,[23,42,30],[155,18,158,29],[23,125,68,127],[24,158,21,139],[151,68,173,143],[280,91,57],['stack',231,24]);
 card('1:2',169,469,[16,31,24],[16,43,137,26],[18,131,57,130],[20,158,18,137],[10,224,151,106],[129,236,44],['rows',348,16]);
 card('1:3',146,469,[14,30,23],[15,43,117,25],[17,129,54,118],[19,156,17,121],[10,227,124,94],[107,242,40],['rows',345,16]);
 card('2:3',231,469,[18,33,27],[18,46,172,28],[20,136,59,157],[22,164,20,188],[14,227,199,111],[168,246,49],['rows',353,22]);
 card('3:2',351,175,[21,28,23],[188,10,128,24],[20,86,51,63],[91,63,16,112],[192,42,147,79],[310,60,40],['bottom',121,21]);
 card('4:2',409,177,[19,28,23],[192,10,146,24],[20,90,54,66],[94,64,16,121],[209,38,187,86],[359,53,43],['bottom',124,21]);
 card('5:2',480,208,[22,32,24],[227,12,161,26],[22,103,56,67],[115,75,18,148],[270,44,201,96],[435,55,49],['bottom',140,24],[95,61,117]);
 card('4:3',367,212,[18,30,24],[194,11,153,25],[18,99,53,66],[92,71,17,119],[183,46,174,103],[325,64,44],['bottom',149,20]);
 card('5:3',474,213,[24,32,25],[252,11,162,26],[24,106,58,77],[113,74,19,149],[242,46,222,104],[424,63,49],['bottom',150,25]);
 return cards;
}
