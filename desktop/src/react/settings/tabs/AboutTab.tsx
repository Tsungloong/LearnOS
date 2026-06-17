import React from 'react';
import { SettingsSection } from '../components/SettingsSection';
import { SettingsRow } from '../components/SettingsRow';
import { ExpandableRow } from '../components/ExpandableRow';
import appIconUrl from '../../../icon.png';
import styles from '../Settings.module.css';

export function AboutTab() {
  return (
    <div className={`${styles['settings-tab-content']} ${styles['active']}`} data-tab="about">
      <div className={styles['about-hero']}>
        <img className={styles['about-icon']} src={appIconUrl} alt="LearnOS" />
        <div className={styles['about-name']}>LearnOS</div>
        <div className={styles['about-tagline']}>个性化教学智能体系统</div>
      </div>

      <SettingsSection>
        <SettingsRow
          label="产品定位"
          control={<span>学习画像、路径规划、资源生成与评估闭环</span>}
        />
        <SettingsRow
          label="开源协议"
          control={<span>Apache License 2.0</span>}
        />
        <SettingsRow
          label="开源致谢"
          layout="stacked"
          control={<span>基于 Apache 2.0 许可的开源能力改造。</span>}
        />
      </SettingsSection>

      <ExpandableRow label="查看 Apache 2.0 许可全文">
        <pre className={styles['about-license-text']}>{LICENSE_TEXT}</pre>
      </ExpandableRow>
    </div>
  );
}

const LICENSE_TEXT = `Apache License, Version 2.0

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.`;
