import React from 'react';

interface LoginStorefrontSceneProps {
  /** Solo muestra los estantes con productos y "¡Buenas ventas!" cuando el negocio tiene POS activo. */
  showPosScene: boolean;
}

/**
 * 406a · Interior del negocio (SVG fiel a 394a / pos-desktop).
 * Se ilumina y acerca cuando sube la cortina metálica tras un acceso aceptado.
 */
export const LoginStorefrontScene: React.FC<LoginStorefrontSceneProps> = ({
  showPosScene,
}) => {
  return (
    <svg
      className="login-dentro"
      role="img"
      aria-label={
        showPosScene
          ? 'Interior del negocio con los estantes llenos y la caja lista'
          : 'Interior de la oficina lista para trabajar'
      }
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMax slice"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
      }}
    >
      <rect width="1440" height="900" fill="#F4CD78" />
      {showPosScene && (
        <g id="productos">
          <rect x="50" y="244" width="54" height="86" fill="#F6F4E6" />
          <circle cx="77" cy="284" r="15" fill="#E89A1C" />
          <rect x="111" y="244" width="54" height="86" fill="#F6F4E6" />
          <circle cx="138" cy="284" r="15" fill="#E89A1C" />
          <rect x="172" y="244" width="54" height="86" fill="#F6F4E6" />
          <circle cx="199" cy="284" r="15" fill="#E89A1C" />
          <rect x="233" y="244" width="54" height="86" fill="#F6F4E6" />
          <circle cx="260" cy="284" r="15" fill="#E89A1C" />
          <path d="M321 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="312" y="284" width="28" height="22" fill="#F2D13D" />
          <path d="M356 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="347" y="284" width="28" height="22" fill="#F2D13D" />
          <path d="M391 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="382" y="284" width="28" height="22" fill="#F2D13D" />
          <path d="M426 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="417" y="284" width="28" height="22" fill="#F2D13D" />
          <path d="M479 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#8FD14F" />
          <rect x="470" y="284" width="28" height="22" fill="#E89A1C" />
          <path d="M514 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#8FD14F" />
          <rect x="505" y="284" width="28" height="22" fill="#E89A1C" />
          <rect x="558" y="272" width="38" height="58" rx="4" fill="#2F6B1A" />
          <rect x="558" y="288" width="38" height="24" fill="#D9482B" />
          <rect x="603" y="272" width="38" height="58" rx="4" fill="#2F6B1A" />
          <rect x="603" y="288" width="38" height="24" fill="#D9482B" />
          <rect x="648" y="272" width="38" height="58" rx="4" fill="#2F6B1A" />
          <rect x="648" y="288" width="38" height="24" fill="#D9482B" />
          <path d="M717 254h52l6 14v62h-64v-62z" fill="#D9482B" />
          <rect x="725" y="284" width="36" height="24" fill="#F6F4E6" />
          <path d="M788 254h52l6 14v62h-64v-62z" fill="#D9482B" />
          <rect x="796" y="284" width="36" height="24" fill="#F6F4E6" />
          <path d="M877 254h52l6 14v62h-64v-62z" fill="#2F6B1A" />
          <rect x="885" y="284" width="36" height="24" fill="#F2D13D" />
          <path d="M948 254h52l6 14v62h-64v-62z" fill="#2F6B1A" />
          <rect x="956" y="284" width="36" height="24" fill="#F2D13D" />
          <path d="M1019 254h52l6 14v62h-64v-62z" fill="#2F6B1A" />
          <rect x="1027" y="284" width="36" height="24" fill="#F2D13D" />
          <path d="M1090 254h52l6 14v62h-64v-62z" fill="#2F6B1A" />
          <rect x="1098" y="284" width="36" height="24" fill="#F2D13D" />
          <path d="M1182 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#1F5C8A" />
          <rect x="1173" y="284" width="28" height="22" fill="#7A3B1E" />
          <path d="M1217 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#1F5C8A" />
          <rect x="1208" y="284" width="28" height="22" fill="#7A3B1E" />
          <path d="M1252 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#1F5C8A" />
          <rect x="1243" y="284" width="28" height="22" fill="#7A3B1E" />
          <path d="M1287 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#1F5C8A" />
          <rect x="1278" y="284" width="28" height="22" fill="#7A3B1E" />
          <path d="M1340 226h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="1331" y="284" width="28" height="22" fill="#F6F4E6" />
          <rect x="30" y="330" width="1380" height="14" fill="#8A5220" />
          <rect x="30" y="344" width="1380" height="8" fill="#5F3511" opacity=".35" />
          <path d="M59 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#7A3B1E" />
          <rect x="50" y="434" width="28" height="22" fill="#2F6B1A" />
          <path d="M94 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#7A3B1E" />
          <rect x="85" y="434" width="28" height="22" fill="#2F6B1A" />
          <path d="M147 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#F6F4E6" />
          <rect x="138" y="434" width="28" height="22" fill="#1F5C8A" />
          <path d="M182 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#F6F4E6" />
          <rect x="173" y="434" width="28" height="22" fill="#1F5C8A" />
          <path d="M217 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#F6F4E6" />
          <rect x="208" y="434" width="28" height="22" fill="#1F5C8A" />
          <rect x="261" y="422" width="38" height="58" rx="4" fill="#D9482B" />
          <rect x="261" y="438" width="38" height="24" fill="#8FD14F" />
          <rect x="306" y="422" width="38" height="58" rx="4" fill="#D9482B" />
          <rect x="306" y="438" width="38" height="24" fill="#8FD14F" />
          <rect x="351" y="422" width="38" height="58" rx="4" fill="#D9482B" />
          <rect x="351" y="438" width="38" height="24" fill="#8FD14F" />
          <rect x="414" y="422" width="38" height="58" rx="4" fill="#D9482B" />
          <rect x="414" y="438" width="38" height="24" fill="#8FD14F" />
          <rect x="459" y="422" width="38" height="58" rx="4" fill="#D9482B" />
          <rect x="459" y="438" width="38" height="24" fill="#8FD14F" />
          <rect x="504" y="422" width="38" height="58" rx="4" fill="#D9482B" />
          <rect x="504" y="438" width="38" height="24" fill="#8FD14F" />
          <rect x="549" y="422" width="38" height="58" rx="4" fill="#D9482B" />
          <rect x="549" y="438" width="38" height="24" fill="#8FD14F" />
          <rect x="612" y="422" width="38" height="58" rx="4" fill="#8FD14F" />
          <rect x="612" y="438" width="38" height="24" fill="#2F6B1A" />
          <rect x="657" y="422" width="38" height="58" rx="4" fill="#8FD14F" />
          <rect x="657" y="438" width="38" height="24" fill="#2F6B1A" />
          <rect x="702" y="422" width="38" height="58" rx="4" fill="#8FD14F" />
          <rect x="702" y="438" width="38" height="24" fill="#2F6B1A" />
          <rect x="747" y="422" width="38" height="58" rx="4" fill="#8FD14F" />
          <rect x="747" y="438" width="38" height="24" fill="#2F6B1A" />
          <path d="M819 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#2F6B1A" />
          <rect x="810" y="434" width="28" height="22" fill="#8FD14F" />
          <path d="M854 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#2F6B1A" />
          <rect x="845" y="434" width="28" height="22" fill="#8FD14F" />
          <path d="M904 404h52l6 14v62h-64v-62z" fill="#7A3B1E" />
          <rect x="912" y="434" width="36" height="24" fill="#F2D13D" />
          <path d="M975 404h52l6 14v62h-64v-62z" fill="#7A3B1E" />
          <rect x="983" y="434" width="36" height="24" fill="#F2D13D" />
          <path d="M1046 404h52l6 14v62h-64v-62z" fill="#7A3B1E" />
          <rect x="1054" y="434" width="36" height="24" fill="#F2D13D" />
          <path d="M1135 404h52l6 14v62h-64v-62z" fill="#F2D13D" />
          <rect x="1143" y="434" width="36" height="24" fill="#F6F4E6" />
          <path d="M1206 404h52l6 14v62h-64v-62z" fill="#F2D13D" />
          <rect x="1214" y="434" width="36" height="24" fill="#F6F4E6" />
          <path d="M1277 404h52l6 14v62h-64v-62z" fill="#F2D13D" />
          <rect x="1285" y="434" width="36" height="24" fill="#F6F4E6" />
          <path d="M1369 376h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="1360" y="434" width="28" height="22" fill="#F6F4E6" />
          <rect x="30" y="480" width="1380" height="14" fill="#8A5220" />
          <rect x="30" y="494" width="1380" height="8" fill="#5F3511" opacity=".35" />
          <rect x="50" y="572" width="38" height="58" rx="4" fill="#F6F4E6" />
          <rect x="50" y="588" width="38" height="24" fill="#7A3B1E" />
          <rect x="95" y="572" width="38" height="58" rx="4" fill="#F6F4E6" />
          <rect x="95" y="588" width="38" height="24" fill="#7A3B1E" />
          <path d="M167 526h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#E89A1C" />
          <rect x="158" y="584" width="28" height="22" fill="#8FD14F" />
          <path d="M202 526h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#E89A1C" />
          <rect x="193" y="584" width="28" height="22" fill="#8FD14F" />
          <path d="M237 526h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#E89A1C" />
          <rect x="228" y="584" width="28" height="22" fill="#8FD14F" />
          <rect x="281" y="544" width="54" height="86" fill="#F2D13D" />
          <circle cx="308" cy="584" r="15" fill="#F6F4E6" />
          <rect x="342" y="544" width="54" height="86" fill="#F2D13D" />
          <circle cx="369" cy="584" r="15" fill="#F6F4E6" />
          <rect x="403" y="544" width="54" height="86" fill="#F2D13D" />
          <circle cx="430" cy="584" r="15" fill="#F6F4E6" />
          <rect x="464" y="544" width="54" height="86" fill="#F2D13D" />
          <circle cx="491" cy="584" r="15" fill="#F6F4E6" />
          <path d="M552 526h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="543" y="584" width="28" height="22" fill="#8FD14F" />
          <path d="M587 526h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="578" y="584" width="28" height="22" fill="#8FD14F" />
          <path d="M622 526h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="613" y="584" width="28" height="22" fill="#8FD14F" />
          <rect x="666" y="572" width="38" height="58" rx="4" fill="#8FD14F" />
          <rect x="666" y="588" width="38" height="24" fill="#D9482B" />
          <rect x="711" y="572" width="38" height="58" rx="4" fill="#8FD14F" />
          <rect x="711" y="588" width="38" height="24" fill="#D9482B" />
          <rect x="756" y="572" width="38" height="58" rx="4" fill="#8FD14F" />
          <rect x="756" y="588" width="38" height="24" fill="#D9482B" />
          <path d="M825 554h52l6 14v62h-64v-62z" fill="#2F6B1A" />
          <rect x="833" y="584" width="36" height="24" fill="#7A3B1E" />
          <path d="M896 554h52l6 14v62h-64v-62z" fill="#2F6B1A" />
          <rect x="904" y="584" width="36" height="24" fill="#7A3B1E" />
          <rect x="979" y="544" width="54" height="86" fill="#8FD14F" />
          <circle cx="1006" cy="584" r="15" fill="#7A3B1E" />
          <rect x="1040" y="544" width="54" height="86" fill="#8FD14F" />
          <circle cx="1067" cy="584" r="15" fill="#7A3B1E" />
          <rect x="1101" y="544" width="54" height="86" fill="#8FD14F" />
          <circle cx="1128" cy="584" r="15" fill="#7A3B1E" />
          <path d="M1186 554h52l6 14v62h-64v-62z" fill="#F2D13D" />
          <rect x="1194" y="584" width="36" height="24" fill="#2F6B1A" />
          <path d="M1257 554h52l6 14v62h-64v-62z" fill="#F2D13D" />
          <rect x="1265" y="584" width="36" height="24" fill="#2F6B1A" />
          <path d="M1349 526h10v24q9 8 9 20v60h-28v-60q0-12 9-20z" fill="#D9482B" />
          <rect x="1340" y="584" width="28" height="22" fill="#F6F4E6" />
          <rect x="30" y="630" width="1380" height="14" fill="#8A5220" />
          <rect x="30" y="644" width="1380" height="8" fill="#5F3511" opacity=".35" />
        </g>
      )}
      <rect y="690" width="1440" height="210" fill="#2F6B1A" />
      <rect y="676" width="1440" height="22" fill="#7A4518" />
      <rect x="90" y="698" width="3" height="202" fill="#24560F" />
      <rect x="180" y="698" width="3" height="202" fill="#24560F" />
      <rect x="270" y="698" width="3" height="202" fill="#24560F" />
      <rect x="360" y="698" width="3" height="202" fill="#24560F" />
      <rect x="450" y="698" width="3" height="202" fill="#24560F" />
      <rect x="540" y="698" width="3" height="202" fill="#24560F" />
      <rect x="630" y="698" width="3" height="202" fill="#24560F" />
      <rect x="720" y="698" width="3" height="202" fill="#24560F" />
      <rect x="810" y="698" width="3" height="202" fill="#24560F" />
      <rect x="900" y="698" width="3" height="202" fill="#24560F" />
      <rect x="990" y="698" width="3" height="202" fill="#24560F" />
      <rect x="1080" y="698" width="3" height="202" fill="#24560F" />
      <rect x="1170" y="698" width="3" height="202" fill="#24560F" />
      <rect x="1260" y="698" width="3" height="202" fill="#24560F" />
      <rect x="1350" y="698" width="3" height="202" fill="#24560F" />
      <rect x="684" y="640" width="72" height="40" fill="#20261F" />
      <rect x="520" y="400" width="400" height="250" rx="14" fill="#20261F" />
      <rect x="534" y="414" width="372" height="222" rx="4" fill="#FFFFFF" />
      <g className="login-buenas">
        {showPosScene ? (
          <>
            <text
              x="720"
              y="505"
              textAnchor="middle"
              style={{ fontFamily: "'Login Titulo', system-ui, sans-serif", fontWeight: 800 }}
              fontSize="50"
              fill="#2F6B1A"
            >
              ¡Buenas
            </text>
            <text
              x="720"
              y="560"
              textAnchor="middle"
              style={{ fontFamily: "'Login Titulo', system-ui, sans-serif", fontWeight: 800 }}
              fontSize="50"
              fill="#2F6B1A"
            >
              ventas!
            </text>
          </>
        ) : (
          <>
            <text
              x="720"
              y="505"
              textAnchor="middle"
              style={{ fontFamily: "'Login Titulo', system-ui, sans-serif", fontWeight: 800 }}
              fontSize="50"
              fill="#2F6B1A"
            >
              ¡Buen
            </text>
            <text
              x="720"
              y="560"
              textAnchor="middle"
              style={{ fontFamily: "'Login Titulo', system-ui, sans-serif", fontWeight: 800 }}
              fontSize="50"
              fill="#2F6B1A"
            >
              día!
            </text>
          </>
        )}
        <text
          x="720"
          y="606"
          textAnchor="middle"
          style={{ fontFamily: "'Login Texto', system-ui, sans-serif" }}
          fontSize="18"
          fill="#454D42"
        >
          Preparando tu negocio…
        </text>
      </g>
      <g className="login-recibo">
        <path d="M1005 606v-74h90v74z" fill="#FFFFFF" />
        <path d="M1018 550h64M1018 566h64M1018 582h40" stroke="#6B7267" strokeWidth="4" />
      </g>
      <rect x="985" y="600" width="130" height="78" rx="8" fill="#20261F" />
    </svg>
  );
};
