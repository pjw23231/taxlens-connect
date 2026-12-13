# TaxLens Connect

휴대폰에서 고른 영수증 사진을 사용자의 PC 작업대로 직접 보내는 기말 프로젝트의 연결 모듈입니다. PC에 설치된 TaxLens 작업대가 필요합니다. 이 저장소에는 연결과 촬영 안내를 위한 코드만 포함합니다.

## 사용 순서

1. PC 작업대에서 **휴대폰 연결 → 인터넷으로 연결**을 선택하고 작업대 탭을 열어 둡니다.
2. 휴대폰 기본 카메라로 PC의 QR을 읽습니다. 직접 주소를 열었다면 PC의 **QR을 읽기 어려울 때**를 펼쳐 일회용 코드를 입력합니다. 개인 코드나 QR은 다른 사람에게 공유하지 마세요.
3. **PC와 연결**을 누릅니다. 연결이 완료되면 카메라 또는 앨범에서 사진 한 장을 선택하고 안내를 확인합니다.
4. **PC로 보내고 분류하기**를 누르면 선택한 사진만 다시 JPEG로 만들어 연결된 PC로 전송합니다. 숫자는 PC 작업대에서 대조합니다. 사용 후 연결을 종료합니다.

## 처리 범위

- Streamlit 앱은 브라우저 두 개가 연결을 시작할 때 필요한 [WebRTC 연결 정보](https://webrtc.org/getting-started/peer-connections)를 교환합니다. 임의의 연결 코드에서 파생한 방 식별자와 AES-GCM으로 암호화한 연결 메시지를 사용합니다. 연결 정보는 한 서버 프로세스의 메모리에서 최대 15분 동안 유효합니다. 만료 항목은 다음 요청 때 제거합니다. 여러 서버 인스턴스에 걸친 연결은 지원하지 않습니다.
- 브라우저는 Google의 STUN 서비스로 네트워크 주소를 확인합니다. [WebRTC 데이터 채널](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels)로 PC가 촬영 안내용 가중치를 전달하고 휴대폰이 선택한 사진을 전송합니다. TURN 중계와 서버 파일 업로드 기능은 사용하지 않습니다.
- Streamlit 코드에는 사진 수신 위젯, DB, 원본 이미지, 모델 가중치, OCR 결과, 계정 비밀값이 없습니다. 연결 과정에서 호스팅 사업자와 STUN 서비스에는 네트워크 접속 정보가 보일 수 있습니다. 상대 기기가 내 PC인지 확인하세요.
- 실습용으로 만든 앱입니다. 신뢰하는 기기와 공개 예제로만 시험하세요. 직접 연결이 차단된 환경에서는 네트워크를 바꾸거나 PC의 사진 가져오기를 이용하세요. 자동 신고와 세무 판정을 수행하지 않습니다.

## 실행

Python 3.12 환경에서 아래 두 명령을 실행합니다.

~~~sh
python -m pip install -r requirements.txt
python -m streamlit run streamlit_app.py
~~~

[Streamlit Community Cloud](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/deploy)에 배포할 때 기본 브랜치는 `main`, 진입 파일은 `streamlit_app.py`입니다. PC 작업대는 지정된 앱 주소에서 온 연결 메시지만 받습니다. 다른 주소로 배포하면 PC 쪽 허용 주소도 맞춰야 합니다.
