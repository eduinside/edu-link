// src/client/pages/CliGuideCard.tsx
// 개발자 도구 > 명령(CLI)으로 관리하기 안내. docs/pages-cli-plan.md
// Claude Code 같은 AI 도구가 웹 화면 대신 edulink.mjs 로 HTML·단축주소·설문·페이지를 다루게 하는 방법.
import React, { useState } from 'react';
import { Button, Card, CardContent } from '@heroui/react';
import { Terminal, Download, Copy, Check, Sparkles } from 'lucide-react';

const SETUP = `# 1) 명령 받기 + Claude Code 스킬 설치 (PowerShell)
iwr https://dgedu.link/tools/edulink/edulink.mjs -OutFile edulink.mjs
node edulink.mjs install-skill

# 2) 키 넣기: 사용자 환경 변수(모든 폴더에서 씀) 또는 프로젝트 폴더 .env
setx EDULINK_API_KEY "edulink_발급받은_키"
#   .env 에 넣을 때:  EDULINK_API_KEY=edulink_발급받은_키   (.gitignore 에 .env 추가)

# 3) 확인
node edulink.mjs whoami`;

const COMMANDS = `site new 알림사이트 --title "3학년 2반 알림"   # 사이트 뼈대
site push 알림사이트 --dry-run                  # 할 일 미리 보기
site push 알림사이트 [--publish]                # 올리기(바뀐 것만), 게시
site pull 주소 폴더                             # 웹에서 만든 사이트 가져오기
html publish --file dist/app.html --slug my-app # HTML 새 판
link create https://… --slug 주소               # 단축주소
link import links.csv                           # 단축주소 여러 개
survey push 만족도.survey.json                  # 설문 만들기·고치기
survey results 주소 --json                      # 응답(전화·이메일·주소는 가림)`;

const PAGE_SAMPLE = `이번 주 준비물은 **색연필**입니다.
- 월: 체육복

@heading 학교 행사 {level=3}
@image assets/교정.jpg {alt="봄 교정" width=wide}
@youtube https://youtu.be/영상ID
@link [참가 신청](https://forms.gle/…) {style=button align=center}
@file assets/가정통신문.hwpx {caption="11월 가정통신문"}`;

const ASKS = [
  '이 폴더 내용으로 에듀링크에 우리 반 알림 사이트를 만들어 줘(게시는 하지 말고).',
  '에듀링크 \'dg-3-2\' 사이트를 가져와서 1주차 페이지에 이 사진들을 넣어 줘.',
  '이 HTML 앱을 에듀링크 my-app 주소에 새 판으로 올려 줘.',
  '이 엑셀의 링크들을 에듀링크 단축주소로 만들고 QR 도 받아 줘.',
  '학부모 만족도 설문을 만들어 줘. 문항은 5개, 마감은 12월 20일.',
  '\'manjok2026\' 설문 결과를 문항별로 정리해 줘.',
];

function CopyPre({ text, tone = 'emerald' }: { text: string; tone?: 'emerald' | 'blue' }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* noop */ }
  };
  return (
    <div className="relative">
      <pre className={`bg-slate-950 p-3 pr-10 rounded-xl font-mono text-[10px] overflow-x-auto ${tone === 'blue' ? 'text-blue-300' : 'text-emerald-300'}`}>{text}</pre>
      <button type="button" onClick={copy} aria-label="복사"
        className="absolute top-2 right-2 p-1.5 rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700">
        {done ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      </button>
    </div>
  );
}

export function CliGuideCard() {
  return (
    <Card className="bg-slate-900 border border-slate-800 text-slate-300 rounded-xl shadow-lg">
      <CardContent className="p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
          <Terminal className="w-4 h-4 text-emerald-400" />
          <h4 className="font-bold text-sm text-slate-100 font-sans">명령(CLI)으로 관리하기 - Claude Code에서 쓰기</h4>
        </div>

        <div className="space-y-2 text-xs leading-relaxed">
          <p className="text-[11px] text-slate-400">
            Claude Code 같은 AI 도구에 말로 부탁하면 HTML 공유, 단축주소, 설문, 페이지(사이트)를 화면에 들어오는 대신 명령으로 만들고 고칩니다.
            페이지는 내 컴퓨터 폴더(설정 파일 + 페이지마다 마크다운 파일)로 관리되고, 다시 올리면 바뀐 블록이 반영됩니다.
            <strong className="text-slate-200"> 'CLI용' 키</strong>가 필요하고 컴퓨터에 <strong className="text-slate-200">Node.js 18 이상</strong>이 있어야 합니다.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button as="a" href="/tools/edulink/edulink.mjs" download size="sm" variant="flat" className="h-7 text-[11px] bg-slate-800 text-slate-100 font-semibold"
              startContent={<Download className="w-3 h-3" />}>edulink.mjs 받기</Button>
            <Button as="a" href="/tools/edulink/SKILL.md" target="_blank" size="sm" variant="flat" className="h-7 text-[11px] bg-slate-800 text-slate-100 font-semibold"
              startContent={<Sparkles className="w-3 h-3" />}>Claude Code 스킬(SKILL.md) 보기</Button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold text-slate-200">처음 한 번 준비</p>
          <CopyPre text={SETUP} />
          <p className="text-[10px] text-slate-500">
            <span className="font-mono">install-skill</span> 은 명령과 사용 설명을 <span className="font-mono">~/.claude/skills/edulink/</span> 에 넣습니다.
            새로 연 Claude Code 세션부터 어느 프로젝트에서든 에듀링크 작업을 알아서 이 명령으로 처리합니다.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold text-slate-200">Claude Code에 이렇게 부탁하면 됩니다</p>
          <ul className="space-y-1 text-[11px] text-slate-300">
            {ASKS.map((a) => <li key={a} className="flex gap-1.5"><span className="text-emerald-400">›</span><span>{a}</span></li>)}
          </ul>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold text-slate-200">직접 쓸 때 자주 쓰는 명령 <span className="font-normal text-slate-500">(앞에 node edulink.mjs, 전체는 help)</span></p>
          <CopyPre text={COMMANDS} tone="blue" />
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold text-slate-200">페이지 파일 쓰는 법</p>
          <p className="text-[10px] text-slate-400">마크다운 줄은 본문 블록, <span className="font-mono">@</span> 로 시작하는 줄은 제목·그림·영상·버튼·파일 같은 다른 블록이 됩니다. 그림과 파일은 내 컴퓨터 파일 경로로 적습니다.</p>
          <CopyPre text={PAGE_SAMPLE} />
        </div>

        <div className="rounded-xl border border-slate-700 bg-slate-800/60 p-3 space-y-1 text-[11px] text-slate-300">
          <p className="font-bold text-slate-100">알아 두기</p>
          <p>· 올리기는 초안에 반영됩니다. 공개 화면 게시는 '게시까지 해 줘'라고 부탁하거나 <span className="font-mono">--publish</span> 를 붙였을 때 합니다.</p>
          <p>· 편집기에서 고친 페이지를 로컬에서도 고쳤다면 덮어쓰는 대신 멈추고 알려 줍니다. 가져오기(pull)나 로컬로 덮기(--force) 중에서 고르세요.</p>
          <p>· 지우기는 확인(--yes)을 거쳐야 실행됩니다. 설문 응답의 전화·이메일·주소는 가려서 받습니다(원본 CSV는 설문 화면에서).</p>
          <p>· 화면에서 할 때와 같은 한도가 함께 계산됩니다(고급사용자: 그림 하루 30장, 파일 하루 10개, HTML 하루 20번).</p>
          <p>· 키는 비밀번호와 같습니다. 새어 나갔다면 위 목록에서 바로 지우고 새로 발급하세요.</p>
        </div>
      </CardContent>
    </Card>
  );
}
