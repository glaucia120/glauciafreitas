export interface CategoryEditorialConfig {
  slug: string;
  subtitle: string;
  exclusive_image_url: string;
  exclusive_image_alt: string;
  seo_title: string;
  seo_description: string;
  keywords: string[];
  /**
   * Verbatim approved editorial content rendered with `.editorial-prose`
   * (starts right below the page header H1 + subtitle; contains H2, p, ul, li, strong, a).
   */
  content_html: string;
  books_heading: string;
}

export const CATEGORY_EDITORIAL_CONTENT: Record<string, CategoryEditorialConfig> = {
  'emagrecimento-e-habitos-saudaveis': {
    slug: 'emagrecimento-e-habitos-saudaveis',
    subtitle:
      'Alimentação equilibrada, escolhas conscientes e hábitos sustentáveis para cuidar do corpo e construir uma relação mais saudável com a própria rotina.',
    exclusive_image_url: '/src/assets/images/category_emagrecimento_1798202849918.jpg',
    exclusive_image_alt:
      'Mesa com alimentos frescos e naturais, frutas, folhas verdes, abacate, grãos integrais e jarra de água com limão sob luz natural suave',
    seo_title: 'Emagrecimento e Hábitos Saudáveis: Alimentação e Bem-Estar',
    seo_description:
      'Descubra conteúdos sobre emagrecimento consciente, alimentação equilibrada e hábitos saudáveis para construir uma rotina de cuidados mais sustentável.',
    keywords: [
      'emagrecimento e hábitos saudáveis',
      'alimentação equilibrada',
      'emagrecimento consciente',
      'hábitos saudáveis',
      'rotina saudável',
      'qualidade de vida',
      'planejamento alimentar',
      'atividade física',
      'comportamento alimentar',
    ],
    books_heading: 'Livros para aprofundar o conhecimento',
    content_html: `<p>Cuidar da saúde não precisa significar seguir regras rígidas, eliminar todos os alimentos de que você gosta ou transformar cada dia em uma sequência de obrigações. Uma rotina mais saudável pode começar com escolhas simples, feitas de maneira consciente e adaptadas às necessidades de cada pessoa.</p>
<p>A categoria <strong>Emagrecimento e Hábitos Saudáveis</strong> reúne conteúdos sobre alimentação equilibrada, organização das refeições, atividade física, hidratação e mudanças de comportamento que podem contribuir para uma melhor qualidade de vida. O objetivo é apresentar informações acessíveis para quem deseja compreender melhor esses assuntos e encontrar caminhos possíveis para cuidar da saúde sem depender de soluções radicais.</p>
<p>Emagrecer, quando essa é uma necessidade ou um objetivo individual, é apenas uma das questões relacionadas ao cuidado com o corpo. Aprender a alimentar-se melhor, reconhecer os próprios hábitos e construir uma rotina que possa ser mantida ao longo do tempo também são aspectos importantes.</p>
<h2>O que significa adotar hábitos saudáveis?</h2>
<p>Hábitos saudáveis são comportamentos incorporados ao cotidiano que favorecem o cuidado com a saúde física e o bem-estar geral. Eles podem estar relacionados à alimentação, ao movimento corporal, ao sono, à hidratação e à maneira como organizamos nossas atividades.</p>
<p>Não existe uma única rotina ideal que funcione para todas as pessoas. As necessidades variam conforme a idade, as condições de saúde, a realidade financeira, o trabalho, as responsabilidades familiares e outras circunstâncias individuais.</p>
<p>Por isso, uma mudança sustentável começa com a observação da própria realidade. Em vez de tentar modificar tudo ao mesmo tempo, pode ser mais útil identificar um comportamento que merece atenção e avaliar como ajustá-lo de maneira possível.</p>
<p>Pequenas escolhas, quando se tornam parte da rotina, podem ajudar a construir uma relação mais consciente com a saúde. O importante é que essas mudanças sejam realistas, respeitem os limites individuais e não se transformem em uma fonte permanente de cobrança.</p>
<h2>Alimentação equilibrada: mais variedade e consciência nas escolhas</h2>
<p>A alimentação tem um papel importante na manutenção da saúde. Uma rotina alimentar equilibrada envolve variedade, qualidade dos alimentos e atenção às necessidades do organismo.</p>
<p>Frutas, verduras, legumes, feijões, cereais, proteínas e outras opções podem fazer parte de uma alimentação diversificada. A combinação e a quantidade dos alimentos dependem das necessidades individuais, dos hábitos culturais e das condições de cada pessoa.</p>
<p>Também é importante compreender que alimentação saudável não significa perfeição. Comer fora de casa, participar de encontros familiares ou escolher um alimento por prazer faz parte da vida. Uma refeição isolada não define a qualidade de toda uma rotina alimentar.</p>
<p>Em vez de concentrar a atenção em proibições, vale observar a frequência das escolhas, a variedade dos alimentos e as possibilidades de melhorar gradualmente a organização das refeições.</p>
<p>Planejar compras, preparar alguns alimentos com antecedência e conhecer melhor os ingredientes utilizados no dia a dia são atitudes que podem facilitar esse processo.</p>
<h2>Emagrecimento consciente: por que evitar soluções radicais?</h2>
<p>O emagrecimento é um tema que desperta muitas dúvidas e costuma ser acompanhado por promessas de resultados rápidos. Dietas extremamente restritivas, regras difíceis de manter e expectativas irreais podem criar uma relação desgastante com a alimentação e com o próprio corpo.</p>
<p>Uma abordagem mais consciente considera que o peso corporal é influenciado por diferentes fatores, incluindo alimentação, atividade física, sono, condições de saúde, genética, medicamentos e aspectos emocionais.</p>
<p>Isso significa que não existe uma fórmula universal capaz de produzir os mesmos resultados em todas as pessoas.</p>
<p>Quando o emagrecimento é indicado ou desejado, é importante considerar as necessidades individuais e buscar orientação de profissionais qualificados. Um acompanhamento adequado pode ajudar a estabelecer objetivos realistas e identificar estratégias compatíveis com cada situação.</p>
<p>Mais do que perseguir um número na balança, o cuidado com a saúde pode envolver disposição, qualidade da alimentação, mobilidade, bem-estar e outros indicadores relevantes para a vida cotidiana.</p>
<h2>A importância do movimento corporal na rotina</h2>
<p>A atividade física é outro componente importante de um estilo de vida saudável. Movimentar o corpo regularmente pode contribuir para a saúde cardiovascular, a capacidade funcional, a força muscular e o bem-estar.</p>
<p>Entretanto, praticar atividade física não significa necessariamente frequentar uma academia ou realizar exercícios intensos. Caminhar, dançar, andar de bicicleta, nadar e participar de atividades recreativas são algumas possibilidades.</p>
<p>A escolha depende das preferências, das condições físicas e da realidade de cada pessoa. Para quem está começando, pode ser mais adequado encontrar uma atividade agradável e estabelecer uma frequência compatível com a própria rotina.</p>
<p>Também é importante respeitar os limites do corpo. Pessoas com condições de saúde específicas, dores persistentes ou dúvidas sobre a prática de exercícios devem procurar orientação profissional antes de iniciar ou modificar um programa de atividade física.</p>
<p>A regularidade costuma ser mais importante do que a tentativa de compensar longos períodos de inatividade com esforços excessivos.</p>
<h2>Sono, hidratação e organização: hábitos que também fazem diferença</h2>
<p>Quando pensamos em hábitos saudáveis, é comum concentrar toda a atenção na alimentação e nos exercícios. Porém, outros aspectos da rotina também merecem consideração.</p>
<p>O sono, por exemplo, participa de diferentes processos fisiológicos e está relacionado à recuperação física, à atenção e ao funcionamento do organismo. Manter horários relativamente regulares, criar um ambiente confortável e reduzir estímulos antes de dormir são algumas atitudes que podem favorecer uma rotina de descanso.</p>
<p>A hidratação também faz parte dos cuidados cotidianos. As necessidades de água variam conforme características individuais, clima, alimentação e nível de atividade física. Ter água disponível e observar os próprios hábitos pode ajudar a manter uma ingestão adequada.</p>
<p>A organização das refeições, das compras e dos horários também pode facilitar escolhas mais conscientes. Não é necessário planejar cada detalhe da vida, mas identificar dificuldades recorrentes permite encontrar soluções práticas.</p>
<p>Esses elementos não devem ser tratados isoladamente. Alimentação, movimento, descanso e organização fazem parte de uma rotina integrada, na qual diferentes comportamentos se relacionam.</p>
<h2>Como manter mudanças saudáveis ao longo do tempo?</h2>
<p>Uma das maiores dificuldades de quem deseja melhorar os próprios hábitos é manter as mudanças depois do entusiasmo inicial. Planos muito exigentes podem parecer motivadores no começo, mas se tornam difíceis de conciliar com compromissos, imprevistos e limitações cotidianas.</p>
<p>Uma alternativa é começar com objetivos específicos e possíveis de acompanhar.</p>
<p>Em vez de estabelecer várias metas ao mesmo tempo, escolha uma mudança que faça sentido para sua realidade. Pode ser organizar melhor o café da manhã, incluir mais variedade nas refeições, reservar momentos para caminhar ou estabelecer horários mais regulares para dormir.</p>
<p>Observe o que facilita ou dificulta essa mudança. Se uma estratégia não funcionar, isso não significa necessariamente falta de disciplina. Talvez seja preciso ajustar o horário, reduzir a exigência ou encontrar uma alternativa mais adequada.</p>
<p>Também é importante reconhecer que a rotina não será igual todos os dias. Viagens, períodos de trabalho intenso, compromissos familiares e acontecimentos inesperados podem modificar temporariamente os hábitos.</p>
<p>A constância não depende de executar tudo perfeitamente. Ela envolve encontrar maneiras de retomar os cuidados depois das interrupções e adaptar as escolhas às diferentes fases da vida.</p>
<h2>Uma relação mais equilibrada com a alimentação e o próprio corpo</h2>
<p>A maneira como uma pessoa se relaciona com a alimentação pode envolver emoções, experiências familiares, aspectos culturais e expectativas sociais. Por isso, cuidar da saúde também exige atenção à forma como pensamos sobre comida, peso e aparência.</p>
<p>A culpa constante depois de comer, o medo excessivo de determinados alimentos e a comparação frequente com outros corpos podem tornar a rotina alimentar mais difícil.</p>
<p>Uma relação equilibrada não exige ignorar os cuidados nutricionais, mas permite compreender que a alimentação também envolve prazer, convivência e cultura.</p>
<p>Quando a preocupação com o peso ou a alimentação provoca sofrimento significativo, comportamentos compulsivos ou restrições excessivas, buscar apoio profissional é uma atitude importante. Nutricionistas, médicos e profissionais de saúde mental podem oferecer orientação adequada às necessidades de cada pessoa.</p>
<p>O objetivo é construir uma forma de cuidado que considere a saúde de maneira ampla, sem reduzir o valor pessoal à aparência ou ao número apresentado pela balança.</p>
<h2>Conteúdos para aprender e fazer escolhas mais conscientes</h2>
<p>Nesta categoria, você encontra artigos que abordam diferentes aspectos da alimentação, do emagrecimento e da construção de hábitos saudáveis.</p>
<p>Os conteúdos foram organizados para ajudar a compreender questões práticas do cotidiano, conhecer diferentes possibilidades e refletir sobre mudanças que podem ser incorporadas gradualmente.</p>
<p>Entre os assuntos que fazem parte desta categoria estão:</p>
<ul>
<li>Alimentação equilibrada e variedade de alimentos.</li>
<li>Organização das refeições e planejamento alimentar.</li>
<li>Fome, saciedade e comportamento alimentar.</li>
<li>Consumo de açúcar e alimentos ultraprocessados.</li>
<li>Hidratação e cuidados com o corpo.</li>
<li>Atividade física e movimento corporal.</li>
<li>Dietas restritivas e seus possíveis riscos.</li>
<li>Construção e manutenção de hábitos saudáveis.</li>
<li>Relação entre alimentação, bem-estar e qualidade de vida.</li>
</ul>
<p>Cada tema oferece uma perspectiva específica e pode ajudar o leitor a ampliar seus conhecimentos antes de tomar decisões sobre a própria rotina.</p>
<h2>Livros para aprofundar o conhecimento</h2>
<p>Além dos artigos, os livros de Glaucia Freitas apresentam conteúdos relacionados ao cuidado com a saúde, ao equilíbrio e ao desenvolvimento pessoal.</p>
<p><a href="/livros/emagreca-de-uma-vez-por-todas"><strong>Emagreça de uma Vez por Todas</strong></a> aborda estratégias realistas para o emagrecimento, com atenção à construção de hábitos e à manutenção de escolhas possíveis no cotidiano.</p>
<p><a href="/livros/acalme-a-ansiedade"><strong>Acalme a Ansiedade</strong></a> apresenta reflexões e orientações práticas relacionadas à saúde emocional e à maneira de lidar com situações que provocam preocupação e tensão.</p>
<p><a href="/livros/bem-estar-integrativo"><strong>Bem-Estar Integrativo (Visão Holística)</strong></a> amplia a perspectiva sobre qualidade de vida, considerando diferentes dimensões do bem-estar e a importância de escolhas mais conscientes.</p>
<p>Essas obras complementam os temas apresentados no site e oferecem outras oportunidades de leitura e reflexão.</p>
<h2>Cuidar da saúde é um processo contínuo</h2>
<p>Construir uma rotina saudável não significa alcançar um padrão perfeito nem seguir um conjunto rígido de regras. É um processo que envolve conhecimento, observação e escolhas compatíveis com as necessidades de cada fase da vida.</p>
<p>Algumas mudanças podem acontecer rapidamente, enquanto outras exigem tempo, adaptação e apoio profissional. O mais importante é compreender que alimentação, movimento, descanso e bem-estar fazem parte de um cuidado mais amplo.</p>
<p>Ao explorar os conteúdos desta categoria, você poderá conhecer diferentes perspectivas sobre emagrecimento e hábitos saudáveis, esclarecer dúvidas e encontrar informações para refletir sobre suas próprias escolhas.</p>
<p><strong>Uma vida mais saudável não depende de transformações radicais, mas da construção de cuidados possíveis, conscientes e consistentes ao longo do tempo.</strong></p>`,
  },
};
