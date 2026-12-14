import { detalharComposicao, variacao, avisoCusto } from "../js/composicaoreceita.js";
let f=0; const ok=(n,c)=>{ if(!c){f++;console.log("  X",n)} else console.log("  ok",n)};
const it=(tipo,d,q,v,c,x={})=>({tipo,descricao:d,qtd:q,valor_unit:v,desconto:0,custo_unit:c,aprovado:true,...x});
const oss=[{id:"a",numero:1,cliente:"A",placa:"AAA",veiculo:"Fiat Uno",entregue_em:"2026-12-01",itens:[it("servico","Revisão",1,1000,300),it("peca","Filtro",2,100,60),it("peca","Filtro",1,100,60),it("terceiro","Retífica de cabeçote",1,900,700)]},
 {id:"b",numero:2,cliente:"B",placa:"BBB",veiculo:"VW Gol",entregue_em:"2026-12-02",itens:[it("servico","revisão ",1,500,0),it("peca","Pastilha",1,200,0),it("peca","Do cliente",1,999,0,{fornecida_cliente:true}),it("servico","Sem aprovar",1,999,0,{aprovado:false})]}];
const d=detalharComposicao(oss);
ok("soma por tipo",d.servico.v===1500&&d.peca.v===500&&d.terceiro.v===900);
ok("fornecida e não aprovada ficam de fora",d.peca.lista.length===2&&d.servico.lista.length===1);
ok("mesma O.S. com item repetido conta uma vez",d.peca.lista[0].nome==="Filtro"&&d.peca.lista[0].n===1&&d.peca.lista[0].oss.length===1&&d.peca.lista[0].v===300);
ok("custo lançado só nos itens com custo: sobrou e %",d.peca.vCom===300&&d.peca.custo===180&&d.peca.sobrou===120&&d.peca.sobrouPct===40);
ok("cobertura",Math.abs(d.peca.cobertura-0.6)<1e-9&&Math.abs(d.servico.cobertura-2/3)<1e-9&&d.terceiro.cobertura===1);
ok("mão de obra: sobrou sobre o que tem comissão",d.servico.sobrou===700&&d.servico.sobrouPct===70);
ok("aviso aponta o pior",avisoCusto(d)==="só 60% das peças têm custo lançado");
ok("sem aviso quando coberto",avisoCusto(detalharComposicao([oss[0]]).servico?{servico:{v:1,cobertura:1},peca:{v:1,cobertura:1},terceiro:{v:0,cobertura:1}}:{})==="");
ok("variação",variacao(110,100)===10&&variacao(90,100)===-10&&variacao(5,0)===null);
ok("sobrou por item (Filtro: vendeu 300 com custo, custo 180, sobrou 120 = 40%)",d.peca.lista[0].vCom===300&&d.peca.lista[0].custo===180&&d.peca.lista[0].sobrou===120&&d.peca.lista[0].sobrouPct===40);
ok("item sem custo lançado: sobrou zero e vCom zero",d.peca.lista[1].vCom===0&&d.peca.lista[1].sobrouPct===0);
ok("vazio não quebra",detalharComposicao(null).peca.v===0&&detalharComposicao([]).servico.lista.length===0);
console.log(f?f+" falha(s)":"tudo certo");process.exit(f?1:0);
