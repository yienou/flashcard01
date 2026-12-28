/* ==========================================================================
   IELTS Academic Reading Passages + Morphological Atlas Lemmatizer
   ========================================================================== */
(function () {
  "use strict";

  const PASSAGES = [
    {
      id: "renewable-grid",
      topic: "environment",
      badge: "環境與能源 · IELTS Academic Passage 1",
      title: "Decarbonising the Modern Power Grid",
      zhTitle: "現代電網的脫碳轉型與儲能挑戰",
      paragraphs: [
        "Over the past decade, renewable energy technologies such as solar photovoltaics and offshore wind turbines have expanded at an unprecedented pace, allowing several nations to overtake coal as their primary source of electricity. Yet generating clean electricity is only half of the equation; integrating intermittent power into ageing transmission infrastructure remains a formidable engineering challenge.",
        "Because sunlight and wind fluctuate according to weather patterns rather than household demand, utility operators must maintain substantial reserve capacity to prevent blackouts. Utility-scale battery storage, pumped hydro reservoirs, and smart pricing incentives are increasingly deployed to balance supply and consumption across peak hours.",
        "Ultimately, sustainable decarbonisation requires not merely technological innovation, but coherent regulatory frameworks and long-term investment. When governments align carbon pricing with transparent subsidies for grid modernisation, both industrial consumers and vulnerable communities benefit from cleaner, more resilient energy systems."
      ]
    },
    {
      id: "ai-education",
      topic: "education",
      badge: "教育與科技 · IELTS Academic Passage 2",
      title: "Rethinking Assessment in the Age of Artificial Intelligence",
      zhTitle: "人工智慧時代的高等教育評量重塑",
      paragraphs: [
        "The rapid proliferation of generative artificial intelligence has prompted universities worldwide to reconsider how academic competence should be evaluated. Traditional take-home essays, once regarded as a reliable benchmark of critical thinking, can now be drafted within seconds, blurring the boundary between genuine comprehension and automated synthesis.",
        "Rather than banning digital tools outright, progressive educators advocate redesigning curricula around authentic problem-solving, oral defence, and iterative portfolio assessment. When students are asked to critique algorithmic outputs, verify empirical citations, and justify their methodology in person, technology becomes a catalyst for deeper inquiry rather than a shortcut.",
        "Nevertheless, equitable access remains a pressing concern. Institutions must establish explicit ethical guidelines while ensuring that learners from disadvantaged backgrounds receive adequate mentorship and digital literacy training to thrive in an increasingly automated workforce."
      ]
    },
    {
      id: "urban-heritage",
      topic: "city",
      badge: "城市與建築 · IELTS Academic Passage 3",
      title: "Adaptive Reuse of Historic Urban Architecture",
      zhTitle: "歷史建築的適應性再利用與都市再生",
      paragraphs: [
        "As metropolitan populations swell, municipal planners frequently confront a tension between preserving architectural heritage and accommodating contemporary housing or commercial demand. Demolishing obsolete warehouses, railway terminals, and textile mills in favour of glass skyscrapers often erodes a neighbourhood's cultural identity while generating immense construction waste.",
        "An alternative paradigm, known as adaptive reuse, transforms redundant structures into vibrant libraries, creative studios, and community hubs while retaining their distinctive facades and timber frameworks. Beyond conserving embodied carbon, restored historic districts consistently attract pedestrian traffic and foster local entrepreneurship.",
        "Successful revitalisation, however, depends on careful compromise among architects, conservationists, and residents. Without inclusive zoning policies and affordable housing provisions, aesthetic restoration can inadvertently trigger gentrification, displacing the very artisans and families who gave the district its original character."
      ]
    },
    {
      id: "public-health-sleep",
      topic: "health",
      badge: "健康與醫學 · IELTS Academic Passage 4",
      title: "Circadian Rhythms and Preventive Public Health",
      zhTitle: "晝夜節律、睡眠品質與預防醫學",
      paragraphs: [
        "Chronic sleep deprivation has emerged as a silent epidemic across industrialised societies, driven by shift work, nocturnal screen exposure, and relentless professional expectations. Neuroscientists have demonstrated that circadian rhythms regulate far more than fatigue; they orchestrate hormone secretion, immune surveillance, and memory consolidation.",
        "Longitudinal epidemiological studies reveal that individuals who consistently sleep fewer than six hours per night exhibit elevated risks of cardiovascular disease, metabolic disorder, and cognitive decline. During deep slumber, specialised neural pathways actively clear metabolic waste products accumulated throughout waking hours.",
        "Addressing this crisis demands structural interventions alongside personal discipline. Flexible workplace schedules, urban lighting reforms, and later school start times for adolescents represent cost-effective preventive measures that yield substantial dividends in productivity and public wellbeing."
      ]
    },
    {
      id: "circular-economy",
      topic: "economy",
      badge: "經濟與社會 · IELTS Academic Passage 5",
      title: "From Planned Obsolescence to the Circular Economy",
      zhTitle: "從計畫性汰舊走向循環經濟",
      paragraphs: [
        "For much of the twentieth century, consumer manufacturing relied on a linear model of extraction, mass production, and disposal. Appliances and electronics were frequently engineered with fragile components or sealed enclosures that discouraged repair, accelerating turnover at the expense of finite natural resources.",
        "In response to mounting ecological pressure, policymakers and industrial designers are championing a circular economy centered on durability, modularity, and material recovery. Right-to-repair legislation now compels manufacturers in several jurisdictions to supply spare parts and diagnostic manuals to independent workshops.",
        "Transitioning away from throwaway consumption also entails shifting cultural attitudes. When consumers prioritise longevity and lease shared equipment rather than chasing seasonal novelty, economic prosperity can be decoupled from environmental degradation."
      ]
    }
  ];

  const IRREGULAR = {
    "ran": "run", "running": "run", "went": "go", "gone": "go",
    "took": "take", "taken": "take", "taking": "take",
    "overtook": "overtake", "overtaken": "overtake", "overtaking": "overtake",
    "wrote": "write", "written": "write", "writing": "write",
    "drove": "drive", "driven": "drive", "driving": "drive",
    "rose": "rise", "risen": "rise", "rising": "rise",
    "arose": "arise", "arisen": "arise",
    "grew": "grow", "grown": "grow",
    "knew": "know", "known": "know",
    "chose": "choose", "chosen": "choose",
    "spoke": "speak", "spoken": "speak",
    "broke": "break", "broken": "break",
    "built": "build", "spent": "spend", "kept": "keep",
    "led": "lead", "held": "hold", "met": "meet",
    "paid": "pay", "laid": "lay", "lost": "lose",
    "caught": "catch", "taught": "teach", "bought": "buy", "brought": "bring", "sought": "seek", "thought": "think",
    "children": "child", "men": "man", "women": "woman", "lives": "life", "leaves": "leaf",
    "analyses": "analysis", "criteria": "criterion", "phenomena": "phenomenon", "curricula": "curriculum"
  };

  const BRITISH_TO_US_OR_ALT = [
    ["ising", "izing"], ["ised", "ized"], ["isation", "ization"], ["ise", "ize"],
    ["our", "or"], ["re", "er"], ["ogue", "og"], ["lling", "ling"], ["lled", "led"]
  ];

  function candidateLemmas(rawWord) {
    const w = rawWord.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
    if (!w || w.length < 2) return [];
    const out = [w];
    if (IRREGULAR[w]) out.push(IRREGULAR[w]);

    if (w.endsWith("ies") && w.length > 4) out.push(w.slice(0, -3) + "y");
    if (w.endsWith("ied") && w.length > 4) out.push(w.slice(0, -3) + "y");
    if (w.endsWith("ves") && w.length > 4) { out.push(w.slice(0, -3) + "f"); out.push(w.slice(0, -3) + "fe"); }
    if (w.endsWith("es") && w.length > 3) { out.push(w.slice(0, -2)); out.push(w.slice(0, -1)); }
    if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) out.push(w.slice(0, -1));

    if (w.endsWith("ing") && w.length > 5) {
      const stem = w.slice(0, -3);
      out.push(stem);
      out.push(stem + "e");
      if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
        out.push(stem.slice(0, -1));
      }
    }
    if (w.endsWith("ed") && w.length > 4) {
      const stem = w.slice(0, -2);
      out.push(stem);
      out.push(w.slice(0, -1));
      if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
        out.push(stem.slice(0, -1));
      }
    }
    if (w.endsWith("ly") && w.length > 4) {
      out.push(w.slice(0, -2));
      if (w.endsWith("ily")) out.push(w.slice(0, -3) + "y");
    }

    // British <-> American spelling variants
    const snap = out.slice();
    for (let i = 0; i < snap.length; i++) {
      const cand = snap[i];
      for (let j = 0; j < BRITISH_TO_US_OR_ALT.length; j++) {
        const [uk, us] = BRITISH_TO_US_OR_ALT[j];
        if (cand.endsWith(uk) && cand.length > uk.length + 2) {
          out.push(cand.slice(0, -uk.length) + us);
        } else if (cand.endsWith(us) && cand.length > us.length + 2) {
          out.push(cand.slice(0, -us.length) + uk);
        }
      }
    }
    return out;
  }

  function resolveWordIndex(token, wordToIdxMap) {
    const cands = candidateLemmas(token);
    for (let i = 0; i < cands.length; i++) {
      const hit = wordToIdxMap.get(cands[i]);
      if (hit !== undefined) return hit;
    }
    return -1;
  }

  window.IELTS_PASSAGES = PASSAGES;
  window.AtlasLemmatizer = {
    candidateLemmas: candidateLemmas,
    resolveWordIndex: resolveWordIndex
  };
})();
