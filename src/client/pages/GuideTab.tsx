// src/client/pages/GuideTab.tsx
// 대시보드 > 활용방법. 내용은 아래 SECTIONS 데이터로 두고, 찾기·목차·접기를 화면에서 붙인다.
// 한도 숫자는 서버 값과 맞춘다: routes/sites.ts(그림·파일), utils/htmlShare.ts(HTML), index.ts(API 분당 횟수).
// docs/guide-notices-plan.md
import React, { useMemo, useRef, useState } from 'react';
import {
  Search, X, Rocket, Link2, FileText, LayoutTemplate, FileCode2, Terminal, HelpCircle,
  ChevronDown, ChevronRight, Lock, CheckCircle2, ListOrdered, Lightbulb,
} from 'lucide-react';

export type GuideGoTab = 'links' | 'surveys' | 'pages' | 'html' | 'apikeys' | 'profile' | 'notices';

interface Item {
  id: string;
  title: string;
  body?: string[];   // 문단
  steps?: string[];  // 차례대로 하는 일
  tip?: string;      // 알아 두면 좋은 점
  keys?: string;     // 찾기 낱말(화면에 안 보임)
}

interface Section {
  id: string;
  title: string;
  icon: React.ReactNode;
  tone: string;      // 아이콘 색
  minLevel: number;  // 이 기능을 쓸 수 있는 등급
  tab?: GuideGoTab;
  summary: string;
  items: Item[];
}

const LEVEL_NAME: Record<number, string> = { 1: '일반회원', 2: '인증사용자', 3: '고급사용자', 4: '최고관리자' };

const SECTIONS: Section[] = [
  {
    id: 'start', title: '처음 시작하기', icon: <Rocket />, tone: 'text-brand-600 bg-brand-50', minLevel: 1,
    summary: '에듀링크로 할 수 있는 일, 회원 등급, 주소 정하는 규칙을 먼저 알아 두세요.',
    items: [
      {
        id: 'what', title: '에듀링크로 할 수 있는 일',
        body: [
          '긴 주소를 짧게 줄이는 단축주소, 응답을 모으는 설문, 안내용 웹 페이지(사이트), 직접 만든 HTML 파일 공유를 한 계정으로 씁니다.',
          '만든 것은 모두 dgedu.link/주소 모양으로 공개되고, 대시보드 홈에서 접속 수와 최근 항목을 한눈에 봅니다.',
        ],
        keys: '소개 기능 목록 홈',
      },
      {
        id: 'levels', title: '회원 등급과 쓸 수 있는 기능',
        body: [
          '일반회원(Lv.1): 일반 이메일로 가입한 경우입니다. 만들기 기능은 쓸 수 없습니다.',
          '인증사용자(Lv.2): 허용 도메인(korea.kr, dge.go.kr 등) 메일로 로그인하면 자동으로 올라갑니다. 단축주소를 만들고 QR·통계를 봅니다.',
          '고급사용자(Lv.3): 단축주소에 더해 설문, 페이지, HTML 공유, API 키 발급을 씁니다.',
          '최고관리자(Lv.4): 회원 등급, 허용 도메인, 공지사항 등 서비스 전체를 관리합니다.',
        ],
        keys: '레벨 권한 등급표 lv1 lv2 lv3 lv4 인증 고급',
      },
      {
        id: 'upgrade', title: '등급 올리기 요청하기',
        steps: [
          '왼쪽 메뉴에서 개인정보관리를 엽니다.',
          '아래쪽 등급 올리기 요청에서 올리고 싶은 등급과 쓰려는 곳(예: 학급 설문, 학교 행사 안내 페이지)을 적어 보냅니다.',
          '관리자에게 바로 알림이 갑니다. 등급이 올라가면 화면을 새로 고쳤을 때 메뉴가 늘어납니다. 보낸 요청의 처리 상황도 같은 화면에서 봅니다.',
        ],
        tip: '교육청·학교 메일(dge.go.kr 등)로 로그인하면 인증사용자까지는 요청 없이 바로 올라갑니다.',
        keys: '승급 등업 신청 권한 요청',
      },
      {
        id: 'slug', title: '주소(슬러그) 정하는 규칙',
        body: [
          '주소는 4~20자의 한글, 영문, 숫자, 하이픈(-)으로 정합니다. 예: dgedu.link/3학년2반, dgedu.link/sports-day',
          '단축주소, 설문, 페이지, HTML 공유가 같은 주소 모음을 함께 씁니다. 그래서 같은 주소를 두 곳에 쓸 수 없습니다. 이미 쓰인 주소라고 나오면 다른 낱말을 붙여 보세요.',
          '주소를 정하지 않으면 6자리 무작위 주소가 붙습니다.',
        ],
        keys: '사용자 슬러그 커스텀 주소 한글주소 중복 이미 사용',
      },
    ],
  },
  {
    id: 'links', title: '단축주소', icon: <Link2 />, tone: 'text-blue-600 bg-blue-50', minLevel: 2, tab: 'links',
    summary: '긴 주소를 dgedu.link/주소 로 줄이고, QR 코드와 접속 통계를 함께 씁니다.',
    items: [
      {
        id: 'link-make', title: '단축주소 만들기',
        steps: [
          '단축주소 메뉴의 새 단축주소 만들기에 원래 주소를 붙여 넣고 만들기를 누릅니다.',
          '오른쪽 패널에서 제목, 원하는 주소(사용자 슬러그), 종료일, 비밀번호를 정합니다. 제목은 원래 페이지 제목을 읽어 자동으로 채웁니다.',
          '목록의 복사 단추로 주소를 복사하거나 QR 단추로 QR 코드를 받습니다.',
        ],
        keys: '생성 만들기 줄이기 url',
      },
      {
        id: 'link-pw', title: '비밀번호 걸기',
        body: ['숫자 6자리 비밀번호를 정하면 주소로 들어온 사람이 비밀번호를 넣어야 원래 주소로 연결됩니다. 학부모 대상 자료처럼 아는 사람끼리 나눌 때 씁니다.'],
        keys: 'pin 암호 보호 비번',
      },
      {
        id: 'link-expire', title: '종료일 정하기',
        body: ['종료일이 지나면 주소가 더 이상 연결되지 않습니다. 신청 기간이 정해진 안내문, 행사 공지에 쓰면 기간이 끝난 뒤 따로 지우지 않아도 됩니다.'],
        keys: '만료 기간 마감 자동 비활성',
      },
      {
        id: 'link-qr', title: 'QR 코드 받기',
        body: ['목록의 QR 아이콘을 누르면 QR 코드가 열리고 PNG 그림으로 저장할 수 있습니다. 가정통신문, 교실 게시물, 발표 자료에 넣어 쓰세요.'],
        keys: 'qr코드 큐알 이미지 png 인쇄',
      },
      {
        id: 'link-stats', title: '접속 통계 보기',
        body: ['목록에서 주소를 누르면 오른쪽에 최근 30일 날짜별 접속 수 그래프와 누적 접속 수가 나옵니다.'],
        keys: '클릭 수 통계 그래프 방문',
      },
      {
        id: 'link-edit', title: '연결할 주소 바꾸기',
        body: ['편집에서 원래 주소를 바꾸면 단축주소와 QR 코드는 그대로 두고 연결되는 곳이 바뀝니다. 이미 인쇄해 나눠 준 QR도 새 주소로 연결됩니다.'],
        tip: '해마다 바뀌는 자료(올해 시간표, 이번 학기 설문)는 단축주소 하나를 정해 두고 원래 주소를 바꿔 가며 쓰면 편합니다.',
        keys: '수정 편집 원본 주소 변경 인쇄 qr 그대로',
      },
      {
        id: 'link-public', title: '첫 화면 목록에 공개하기',
        body: ['메인 화면 전체 목록에 공개를 켜면 에듀링크 첫 화면의 최근 링크 목록에 보입니다. 기본은 꺼져 있어 주소를 아는 사람이 들어옵니다.'],
        keys: '공개 비공개 메인 목록 노출',
      },
      {
        id: 'link-filter', title: '많아진 주소 정리하기',
        body: ['목록 위 찾기와 거르기로 제목·주소를 찾고, 화면에서 만든 주소와 API로 만든 주소를 나눠 볼 수 있습니다. 더 쓰지 않는 주소는 비활성으로 돌리거나 지웁니다.'],
        keys: '검색 필터 정렬 삭제 비활성 api',
      },
    ],
  },
  {
    id: 'surveys', title: '설문', icon: <FileText />, tone: 'text-purple-600 bg-purple-50', minLevel: 3, tab: 'surveys',
    summary: '질문을 만들어 dgedu.link/주소 로 응답을 받고, 결과를 그래프와 CSV로 봅니다.',
    items: [
      {
        id: 'sv-make', title: '설문 만들기',
        steps: [
          '설문 메뉴의 새 설문 만들기에 제목을 넣고 만들기를 누르면 오른쪽에 문항 편집 패널이 열립니다.',
          '유형을 골라 질문을 넣습니다. 질문마다 필수 여부와 설명을 정합니다.',
          '응답 조건(종료일, 응답 수 등)과 색 테마를 정하고 저장하면 주소가 생깁니다.',
          '주소나 QR을 나눠 주면 응답자는 로그인 없이 응답합니다.',
        ],
        keys: '생성 만들기 문항 추가',
      },
      {
        id: 'sv-types', title: '질문 유형 9가지',
        body: [
          '단답(이름·낱말), 서술(의견·후기), 선택(하나 고르기), 다중선택(여러 개 고르기), 만족도(1~N점), 휴대전화(하이픈 자동), 이메일(형식 확인), 주소(카카오 우편번호 검색), 미디어(유튜브·그림·동영상을 보여 주기, 응답 없음).',
        ],
        keys: '문항 유형 객관식 주관식 체크박스 라디오 척도 별점 전화번호 우편번호 유튜브 영상',
      },
      {
        id: 'sv-cond', title: '응답 받는 조건 정하기',
        body: [
          '비밀번호, 종료일(이후 자동 마감), 최대 응답 수, 브라우저당 한 번 응답, 마감 뒤 보여 줄 안내 문구를 정할 수 있습니다.',
          '응답을 잠시 멈추려면 목록에서 비활성으로 바꿉니다. 다시 켜면 같은 주소로 이어 받습니다.',
        ],
        keys: '마감 종료 제한 중복 응답 한번 비밀번호 인원',
      },
      {
        id: 'sv-theme', title: '색 테마 고르기',
        body: ['인디고, 에메랄드, 로즈, 앰버, 스카이, 회색 6가지 중에서 설문 화면 색을 고릅니다.'],
        keys: '색상 디자인 꾸미기',
      },
      {
        id: 'sv-result', title: '결과 보기와 내려받기',
        body: [
          '결과 보기에서 통계(응답 분포 그래프), 문항별 응답, 개별 응답(한 사람씩) 세 가지로 봅니다.',
          'CSV 내려받기로 받은 파일은 엑셀에서 바로 열립니다.',
        ],
        keys: '결과 통계 엑셀 csv 다운로드 응답 확인 그래프',
      },
      {
        id: 'sv-privacy', title: '개인정보는 꼭 필요한 만큼',
        body: ['전화번호, 이메일, 주소 질문은 꼭 필요할 때 넣고, 결과를 내려받아 정리한 뒤에는 더 쓰지 않는 설문을 지워 주세요. 학생 대상 설문은 이름 대신 번호를 받는 방법도 좋습니다.'],
        keys: '개인정보 보호 삭제 학생',
      },
    ],
  },
  {
    id: 'pages', title: '페이지', icon: <LayoutTemplate />, tone: 'text-sky-600 bg-sky-50', minLevel: 3, tab: 'pages',
    summary: '학급 안내, 행사 소개 같은 작은 웹 사이트를 블록을 쌓아 만듭니다.',
    items: [
      {
        id: 'pg-make', title: '사이트 만들기',
        steps: [
          '페이지 메뉴의 새 페이지 만들기에 제목과 원하는 주소(비우면 자동)를 넣고 만들기를 누릅니다.',
          '목록에서 편집기를 엽니다. 왼쪽 페이지 목록, 가운데 편집, 오른쪽 미리보기를 함께 보며 작업합니다.',
          '블록 추가 막대에서 본문, 그림 등을 넣습니다. 고친 내용은 자동으로 저장됩니다.',
          '다 만들었으면 위쪽 게시 단추를 눌러 공개합니다.',
        ],
        keys: '사이트 홈페이지 생성 편집기',
      },
      {
        id: 'pg-publish', title: '저장과 게시는 다릅니다',
        body: [
          '편집기에서 고친 내용은 자동 저장되지만 방문자에게는 아직 보이지 않습니다. 게시를 눌러야 그때 내용이 공개 주소에 반영됩니다.',
          '게시 뒤에 고친 내용도 다시 게시해야 보입니다.',
        ],
        keys: '게시 반영 안 바뀜 저장 초안 공개',
      },
      {
        id: 'pg-tree', title: '하위 페이지 만들기',
        body: ['맨 위 페이지 아래에 한 단계 하위 페이지를 둘 수 있습니다. 예: dgedu.link/우리반/공지사항. 하위 페이지는 사이트 메뉴에 자동으로 나옵니다.'],
        keys: '하위 메뉴 트리 단계 구조',
      },
      {
        id: 'pg-blocks', title: '넣을 수 있는 블록',
        body: [
          '본문(굵게, 소제목, 목록 등 마크다운), 제목, 이미지, 파일, 유튜브, 버튼(링크), 임베드(구글 폼·지도·패들릿 등), 구분선.',
          '블록은 위·아래 단추로 순서를 바꾸고 복제할 수 있습니다(파일 블록은 복제 제외). 본문 블록의 쓰는 법 단추에서 서식 예시를 볼 수 있습니다.',
        ],
        keys: '블록 섹션 마크다운 임베드 iframe 유튜브 버튼 구분선 복제',
      },
      {
        id: 'pg-media', title: '그림과 파일 올리기 한도',
        body: [
          '그림: 고급사용자는 한 장 5MB, 하루 30장까지 올립니다. 올린 그림은 자동으로 가볍게 바뀝니다.',
          '파일: 페이지 하나에 한 개, 10MB까지, 고급사용자는 하루 10개까지 올립니다. pdf, hwp, hwpx, docx, xlsx, pptx 같은 문서 파일을 받습니다.',
          '하루 한도는 한국 시간 자정에 다시 채워집니다.',
        ],
        keys: '용량 제한 한도 이미지 사진 첨부 가정통신문 한글파일 업로드',
      },
      {
        id: 'pg-design', title: '디자인 바꾸기',
        body: ['색 테마, 한글 글꼴(고딕, 명조, 손글씨 등), 메뉴 위치(위, 왼쪽, 오른쪽)를 사이트마다 정합니다.'],
        keys: '글꼴 폰트 색 테마 메뉴 위치 꾸미기',
      },
    ],
  },
  {
    id: 'html', title: 'HTML 공유', icon: <FileCode2 />, tone: 'text-emerald-600 bg-emerald-50', minLevel: 3, tab: 'html',
    summary: 'AI 도구 등으로 만든 HTML 파일 하나를 올려 dgedu.link/주소 로 바로 실행하게 합니다.',
    items: [
      {
        id: 'h-use', title: '이럴 때 씁니다',
        body: ['수업용 퀴즈, 타이머, 시뮬레이션처럼 HTML 파일 하나로 된 웹앱을 학생에게 주소나 QR로 나눠 줄 때 씁니다. 학생은 로그인 없이 바로 엽니다.'],
        keys: '웹앱 퀴즈 ai 클로드 챗gpt 제미나이 아티팩트',
      },
      {
        id: 'h-upload', title: '올리고 게시하기',
        steps: [
          'HTML 공유 메뉴의 HTML 파일 올리기에 .html 파일을 끌어 놓습니다.',
          '미리 보기로 잘 열리는지 확인합니다.',
          '게시를 누르면 dgedu.link/주소 로 공개됩니다. 올리면 바로 게시를 켜 두면 이 단계가 줄어듭니다.',
        ],
        keys: '업로드 올리기 게시 공개',
      },
      {
        id: 'h-rule', title: '파일 하나로 만들어 주세요',
        body: [
          '파일 하나에 2MB까지 올립니다(고급사용자 하루 20번).',
          '그림이나 스크립트를 다른 파일로 두면 열리지 않습니다. 파일 안에 넣거나 CDN 주소로 연결해 주세요.',
        ],
        tip: 'AI 도구에 만들어 달라고 할 때 "외부 파일 없이 HTML 파일 하나로"라고 덧붙이면 됩니다.',
        keys: '용량 2mb 깨짐 이미지 안나옴 cdn 한도',
      },
      {
        id: 'h-update', title: '고친 파일로 바꾸기와 되돌리기',
        body: [
          '목록의 새 파일로 바꾸기를 누르면 같은 주소, 같은 QR로 새 판이 올라갑니다.',
          '최근 5개 판을 보관하므로 관리 패널에서 이전 판으로 되돌릴 수 있습니다.',
        ],
        keys: '수정 업데이트 버전 판 되돌리기 이전',
      },
      {
        id: 'h-unpub', title: '게시 해제',
        body: ['게시 해제를 누르면 주소로 들어온 사람에게 게시되지 않은 파일이라는 안내가 나옵니다. 파일과 주소는 그대로 남아 다시 게시하면 바로 공개됩니다.'],
        keys: '비공개 내리기 중지',
      },
      {
        id: 'h-safe', title: '안전하게 실행되는 방식',
        body: [
          '올린 파일은 에듀링크와 분리된 곳(u.dgedu.link)에서 실행되어 로그인 정보에 접근할 수 없습니다.',
          '문제가 있는 파일은 방문자가 신고할 수 있고, 최고관리자가 공개를 중지할 수 있습니다.',
        ],
        keys: '보안 신고 차단 공개 중지',
      },
    ],
  },
  {
    id: 'dev', title: '개발자 도구·명령', icon: <Terminal />, tone: 'text-slate-700 bg-slate-100', minLevel: 3, tab: 'apikeys',
    summary: 'API 키로 다른 프로그램이나 Claude Code 같은 AI 도구에서 에듀링크를 다룹니다.',
    items: [
      {
        id: 'd-keys', title: 'API 키 두 종류',
        body: [
          '단축주소용 키: 학교 홈페이지나 다른 프로그램에서 단축주소 만들기 한 가지를 합니다. 키가 새어도 할 수 있는 일이 적어 안전합니다.',
          'CLI용 키: 명령 도구로 HTML 공유, 단축주소, 설문, 페이지를 모두 다룹니다. 분당 120회까지입니다.',
        ],
        keys: 'api key 키 발급 종류 cli 분당 호출 제한',
      },
      {
        id: 'd-cli', title: '명령 도구(edulink.mjs)와 Claude Code',
        steps: [
          '개발자 도구 메뉴에서 CLI용 키를 발급합니다.',
          '안내에 있는 명령으로 edulink.mjs 를 받고 Claude Code 스킬을 설치합니다. 컴퓨터에 Node.js 18 이상이 있어야 합니다.',
          '키를 환경 변수(EDULINK_API_KEY)나 프로젝트 폴더 .env 에 넣고 whoami 명령으로 확인합니다.',
          'Claude Code에 "이 HTML을 에듀링크 my-app 주소에 새 판으로 올려 줘"처럼 말로 부탁합니다.',
        ],
        tip: '명령으로 올려도 화면에서 올릴 때와 같은 하루 한도가 함께 계산됩니다.',
        keys: 'cli 명령어 터미널 node 클로드코드 스킬 자동화 edulink',
      },
      {
        id: 'd-api', title: '단축주소 API와 QR API',
        body: [
          'POST /api/v1/shorten - 단축주소 만들기. 단축주소용 키나 CLI용 키를 x-api-key 헤더에 넣습니다.',
          'GET /api/v1/qr?data=주소&size=300 - QR 코드 PNG 받기. 키 없이 쓰며, 엑셀 IMAGE 함수나 웹 페이지 그림 주소로 넣을 수 있습니다.',
          '보낼 값, curl·Node.js 예시, 실패 이유는 개발자 도구 메뉴의 쓰는 법에 있습니다.',
        ],
        keys: 'endpoint 엔드포인트 rest 연동 shorten qr 엑셀 image',
      },
      {
        id: 'd-safe', title: '키 관리 주의',
        body: ['키는 비밀번호와 같습니다. .env 파일은 git, 메신저, 공유 폴더에 올리지 마세요. 키가 새어 나갔다면 개발자 도구에서 바로 지우고 새로 발급합니다.'],
        keys: '보안 유출 삭제 재발급 gitignore',
      },
    ],
  },
  {
    id: 'faq', title: '자주 묻는 질문', icon: <HelpCircle />, tone: 'text-amber-600 bg-amber-50', minLevel: 1,
    summary: '자주 받는 질문과 해결 방법을 모았습니다.',
    items: [
      {
        id: 'f-menu', title: '메뉴가 보이지 않거나 만들 수 없다고 나와요',
        body: ['등급에 따라 쓸 수 있는 메뉴가 다릅니다. 위의 회원 등급표에서 내 등급을 확인하고, 필요하면 개인정보관리에서 등급 올리기를 요청하세요.'],
        keys: '권한 없음 안보임 403',
      },
      {
        id: 'f-taken', title: '원하는 주소가 이미 쓰이고 있다고 나와요',
        body: ['단축주소, 설문, 페이지, HTML 공유가 같은 주소 모음을 씁니다. 학교 이름이나 연도를 붙여(예: 운동회-2026) 다른 주소로 정해 주세요.'],
        keys: '중복 슬러그 사용중',
      },
      {
        id: 'f-nochange', title: '페이지를 고쳤는데 공개 화면이 그대로예요',
        body: ['편집기의 게시 단추를 눌러야 공개 화면에 반영됩니다. 게시한 뒤에도 그대로면 새로 고침(Ctrl+F5)을 해 보세요.'],
        keys: '반영 안됨 수정 안 바뀜 캐시',
      },
      {
        id: 'f-broken', title: '주소가 열리지 않는다는 연락을 받았어요',
        body: ['목록에서 그 항목이 비활성인지, 종료일이 지났는지, 비밀번호가 걸려 있는지 확인하세요. HTML 공유는 게시 중인지도 봅니다.'],
        keys: '안열림 접속 안됨 오류 404 연결',
      },
      {
        id: 'f-qr', title: '나눠 준 QR은 그대로 두고 연결할 곳을 바꾸고 싶어요',
        body: ['단축주소 편집에서 원래 주소를 바꾸면 됩니다. 페이지와 HTML 공유는 내용을 고치고 다시 게시하거나 새 파일로 바꾸면 같은 주소, 같은 QR로 이어 갑니다.'],
        keys: 'qr 변경 인쇄 그대로',
      },
      {
        id: 'f-limit', title: '하루 한도를 넘었다고 나와요',
        body: ['그림, 파일, HTML 올리기에는 하루 한도가 있고 한국 시간 자정에 다시 채워집니다. 더 많이 필요하면 공지사항의 안내를 확인하거나 관리자에게 문의하세요.'],
        keys: '한도 초과 제한 429 업로드',
      },
      {
        id: 'f-excel', title: '설문 응답을 엑셀로 정리하고 싶어요',
        body: ['설문 결과 보기에서 CSV 내려받기를 누르면 엑셀에서 바로 열 수 있는 파일을 받습니다.'],
        keys: '엑셀 csv 다운로드 결과',
      },
    ],
  },
];

/* ───────────── 찾기 ───────────── */

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');
const itemText = (it: Item) => [it.title, ...(it.body ?? []), ...(it.steps ?? []), it.tip ?? '', it.keys ?? ''].join(' ');

/** 찾은 낱말을 표시한다(띄어쓰기는 그대로 맞춘다). */
function Hi({ text, q }: { text: string; q: string }) {
  const term = q.trim();
  if (!term) return <>{text}</>;
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${esc})`, 'gi'));
  if (parts.length === 1) return <>{text}</>;
  return <>{parts.map((p, i) => (i % 2 === 1 ? <mark key={i} className="rounded bg-amber-100 px-0.5 text-inherit">{p}</mark> : p))}</>;
}

const QUICK = ['QR', '비밀번호', '게시', '한도', '엑셀', '등급'];

/* ───────────── 화면 ───────────── */

export default function GuideTab({ level, goTab }: { level: number; goTab: (t: GuideGoTab) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const q = norm(query);

  const filtered = useMemo(() => {
    if (!q) return SECTIONS;
    return SECTIONS
      .map((s) => ({ ...s, items: s.items.filter((it) => norm(itemText(it) + s.title).includes(q)) }))
      .filter((s) => s.items.length > 0);
  }, [q]);
  const hitCount = filtered.reduce((n, s) => n + s.items.length, 0);

  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const jump = (id: string) => {
    if (query) setQuery('');
    requestAnimationFrame(() => sectionRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const canUse = (s: Section) => level >= s.minLevel;

  return (
    <div className="animate-fade-in space-y-6">
      {/* 머리 + 찾기 */}
      <section className="rounded-xl bg-gradient-to-r from-blue-600 to-brand-600 p-6 text-white shadow-lg shadow-brand-100/50 md:p-8">
        <h3 className="text-xl font-bold">무엇을 도와드릴까요?</h3>
        <p className="mt-1 text-sm text-brand-100">기능 이름이나 궁금한 낱말을 넣으면 해당 설명을 바로 찾아 줍니다.</p>
        <div className="relative mt-4 max-w-xl">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="예: QR, 비밀번호, 게시, 엑셀"
            aria-label="활용방법 찾기"
            className="h-11 w-full rounded-lg border-0 bg-white pl-9 pr-9 text-sm text-slate-800 shadow-sm outline-none ring-2 ring-transparent placeholder:text-slate-400 focus:ring-white/60"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="찾기 지우기"
              className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-brand-100">많이 찾는 낱말</span>
          {QUICK.map((w) => (
            <button key={w} type="button" onClick={() => setQuery(w)}
              className="rounded-full bg-white/15 px-2.5 py-1 font-semibold text-white transition-colors hover:bg-white/25">{w}</button>
          ))}
        </div>
      </section>

      {/* 좁은 화면 목차 */}
      <nav aria-label="활용방법 목차" className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" onClick={() => jump(s.id)}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-brand-200 hover:text-brand-600 [&_svg]:size-3.5">
            {s.icon}{s.title}
          </button>
        ))}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
        {/* 넓은 화면 목차 */}
        <aside className="hidden lg:block">
          <nav aria-label="활용방법 목차" className="sticky top-0 space-y-1 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
            <p className="px-2 pb-1 pt-1 text-[11px] font-bold text-slate-400">목차</p>
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" onClick={() => jump(s.id)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-slate-600 transition-colors hover:bg-slate-50 hover:text-brand-600">
                <span className={`grid size-6 shrink-0 place-items-center rounded-md [&_svg]:size-3.5 ${s.tone}`}>{s.icon}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
                {!canUse(s) && <Lock className="size-3 shrink-0 text-slate-300" aria-label="지금 등급으로는 쓸 수 없음" />}
              </button>
            ))}
            <div className="mt-2 border-t border-slate-100 pt-2">
              <button type="button" onClick={() => goTab('notices')}
                className="flex w-full items-center gap-1 rounded-lg px-2 py-2 text-left text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-brand-600">
                공지사항 보기<ChevronRight className="size-3.5" />
              </button>
            </div>
          </nav>
        </aside>

        <div className="min-w-0 space-y-6">
          {/* 내 등급 요약 (찾기 중에는 숨김) */}
          {!q && <LevelSummary level={level} goTab={goTab} />}

          {q && (
            <p className="text-sm text-slate-600">
              <strong className="text-slate-800">'{query.trim()}'</strong> 찾기 결과 {hitCount}개
            </p>
          )}

          {q && hitCount === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
              <Search className="mx-auto size-8 text-slate-200" />
              <p className="mt-3 text-sm font-semibold text-slate-700">찾는 내용이 없습니다.</p>
              <p className="mt-1 text-xs text-slate-500">다른 낱말로 찾아보거나 아래 낱말을 눌러 보세요.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {QUICK.map((w) => (
                  <button key={w} type="button" onClick={() => setQuery(w)}
                    className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-brand-200 hover:text-brand-600">{w}</button>
                ))}
              </div>
            </div>
          )}

          {filtered.map((s) => (
            <section key={s.id} ref={(el) => { sectionRefs.current[s.id] = el; }} className="scroll-mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
                <span className={`grid size-9 shrink-0 place-items-center rounded-lg [&_svg]:size-4.5 ${s.tone}`}>{s.icon}</span>
                <div className="min-w-0 flex-1">
                  <h4 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-800">
                    {s.title}
                    {s.minLevel >= 2 && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${canUse(s) ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        {LEVEL_NAME[s.minLevel]}(Lv.{s.minLevel})부터{canUse(s) ? ' · 사용 가능' : ''}
                      </span>
                    )}
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-500">{s.summary}</p>
                </div>
                {s.tab && canUse(s) && (
                  <button type="button" onClick={() => goTab(s.tab!)}
                    className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-brand-50 hover:text-brand-600">
                    바로 가기<ChevronRight className="size-3.5" />
                  </button>
                )}
              </header>

              {s.id === 'start' && !q && <LevelTable level={level} />}

              <ul className="divide-y divide-slate-100">
                {s.items.map((it) => {
                  const isOpen = !!q || open.has(it.id);
                  return (
                    <li key={it.id}>
                      <button type="button" onClick={() => toggle(it.id)} aria-expanded={isOpen} disabled={!!q}
                        className="flex w-full items-center gap-2 px-5 py-3.5 text-left hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-transparent">
                        <span className="min-w-0 flex-1 text-sm font-semibold text-slate-800"><Hi text={it.title} q={query} /></span>
                        {it.steps && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">따라 하기</span>}
                        {!q && <ChevronDown className={`size-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
                      </button>
                      {isOpen && (
                        <div className="space-y-2.5 px-5 pb-4 text-[13px] leading-relaxed text-slate-600">
                          {it.body?.map((p, i) => <p key={i}><Hi text={p} q={query} /></p>)}
                          {it.steps && (
                            <ol className="space-y-1.5">
                              {it.steps.map((st, i) => (
                                <li key={i} className="flex gap-2">
                                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand-600 text-[11px] font-bold text-white">{i + 1}</span>
                                  <span><Hi text={st} q={query} /></span>
                                </li>
                              ))}
                            </ol>
                          )}
                          {it.tip && (
                            <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                              <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" />
                              <span><Hi text={it.tip} q={query} /></span>
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ───────────── 등급 ───────────── */

const FEATURES: { name: string; min: number }[] = [
  { name: '단축주소·QR·통계', min: 2 },
  { name: '설문', min: 3 },
  { name: '페이지', min: 3 },
  { name: 'HTML 공유', min: 3 },
  { name: 'API 키·명령 도구', min: 3 },
  { name: '서비스 관리', min: 4 },
];

function LevelSummary({ level, goTab }: { level: number; goTab: (t: GuideGoTab) => void }) {
  const can = FEATURES.filter((f) => level >= f.min && f.min < 4);
  const next = FEATURES.find((f) => level < f.min && f.min < 4);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <CheckCircle2 className="size-5 text-emerald-500" />
        <h4 className="text-sm font-bold text-slate-800">
          내 등급: {LEVEL_NAME[level] ?? '-'}(Lv.{level})
        </h4>
      </div>
      <p className="mt-2 text-sm text-slate-600">
        {can.length ? <>지금 쓸 수 있는 기능: <strong className="text-slate-800">{can.map((f) => f.name).join(', ')}</strong></> : '지금 등급으로는 만들기 기능을 쓸 수 없습니다.'}
      </p>
      {next && (
        <p className="mt-1 text-xs text-slate-500">
          {LEVEL_NAME[next.min]}(Lv.{next.min})이 되면 {FEATURES.filter((f) => f.min === next.min).map((f) => f.name).join(', ')}도 쓸 수 있습니다.{' '}
          <button type="button" onClick={() => goTab('profile')} className="font-semibold text-brand-600 underline underline-offset-2">등급 올리기 요청</button>
        </p>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <QuickStart icon={<ListOrdered />} title="처음이라면" text="단축주소 하나를 만들고 QR을 받아 보세요." />
        <QuickStart icon={<Lightbulb />} title="학급 안내라면" text="페이지로 안내 사이트를 만들고 게시하세요." />
        <QuickStart icon={<FileText />} title="의견을 모으려면" text="설문을 만들고 결과를 CSV로 받으세요." />
      </div>
    </section>
  );
}

function QuickStart({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700 [&_svg]:size-3.5 [&_svg]:text-brand-500">{icon}{title}</p>
      <p className="mt-0.5 text-xs text-slate-500">{text}</p>
    </div>
  );
}

function LevelTable({ level }: { level: number }) {
  return (
    <div className="overflow-x-auto border-b border-slate-100 px-5 py-4">
      <table className="w-full min-w-[34rem] border-collapse text-xs">
        <thead>
          <tr className="bg-slate-50 text-slate-500">
            <th className="rounded-l-lg px-3 py-2 text-left font-semibold">기능</th>
            {[1, 2, 3, 4].map((lv) => (
              <th key={lv} className={`px-3 py-2 text-center font-semibold last:rounded-r-lg ${lv === level ? 'bg-brand-50 text-brand-700' : ''}`}>
                {LEVEL_NAME[lv]}<br /><span className="font-normal">Lv.{lv}{lv === level ? ' · 내 등급' : ''}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {FEATURES.map((f) => (
            <tr key={f.name} className="text-slate-600">
              <td className="px-3 py-2.5 font-semibold">{f.name}</td>
              {[1, 2, 3, 4].map((lv) => (
                <td key={lv} className={`px-3 py-2.5 text-center ${lv === level ? 'bg-brand-50/50' : ''}`}>
                  {lv >= f.min ? <span className="font-bold text-emerald-600" aria-label="사용 가능">✓</span> : <span className="text-slate-300" aria-label="사용 불가">-</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-slate-500">그림·파일·HTML 하루 한도는 고급사용자 기준입니다. 최고관리자는 한도가 없습니다.</p>
    </div>
  );
}
